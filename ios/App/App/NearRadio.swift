import UIKit
import Capacitor
import CoreBluetooth

final class NearController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(NearRadio())
    }
}

@objc(NearRadio)
public final class NearRadio: CAPPlugin, CAPBridgedPlugin, CBCentralManagerDelegate, CBPeripheralDelegate, CBPeripheralManagerDelegate {
    public let identifier = "NearRadio"
    public let jsName = "NearRadio"
    public let pluginMethods: [CAPPluginMethod] = [
        .init(#selector(start)), .init(#selector(connect)), .init(#selector(stop)), .init(#selector(write)), .init(#selector(drop))
    ]
    private let service = CBUUID(string: "996292e1-5285-4f40-ba84-fdc37b1143fa")
    private let pipe = CBUUID(string: "996292e2-5285-4f40-ba84-fdc37b1143fa")
    private var central: CBCentralManager?
    private var host: CBPeripheralManager?
    private var devices = [String:CBPeripheral]()
    private var remote: CBPeripheral?
    private var subscribers = [String:CBCentral]()
    private var group = false
    private var prefix = "A1"
    private var beacon: CBUUID?
    private var subscriber: CBCentral?
    private var output: CBMutableCharacteristic?
    private var input: CBCharacteristic?
    private var pending: CAPPluginCall?
    private var queued: Data?
    private var timer: Timer?

    public override func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(background),
            name: UIApplication.didEnterBackgroundNotification, object: nil)
    }
    @objc private func background() { reset(true) }
    private func reset(_ signal: Bool) {
        let active = host != nil || central != nil
        timer?.invalidate()
        central?.delegate = nil
        remote?.delegate = nil
        if central?.state == .poweredOn {
            central?.stopScan()
            if let remote { central?.cancelPeripheralConnection(remote) }
        }
        host?.delegate = nil
        if host?.state == .poweredOn { host?.stopAdvertising(); host?.removeAllServices() }
        pending?.reject("Disconnected")
        host = nil; central = nil; output = nil; input = nil; subscriber = nil
        subscribers.removeAll()
        remote = nil; queued = nil; pending = nil; devices.removeAll()
        if signal && active { notifyListeners("radio", data:["type":"down"]) }
    }
    private func deadline(_ seconds: Double) {
        timer?.invalidate()
        timer = Timer.scheduledTimer(withTimeInterval: seconds, repeats: false) { [weak self] _ in self?.reset(true) }
    }
    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.reset(false); call.resolve() }
    }
    @objc func start(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.reset(false)
            self.group = call.getBool("group") == true
            self.prefix = self.group ? "A2" : "A1"
            guard let code = call.getString("code"), code.range(of:"^[0-9]{6}$",options:.regularExpression) != nil else {
                call.reject("Invalid code"); return
            }
            self.beacon = CBUUID(string:self.prefix + code + String(self.service.uuidString.dropFirst(8)))
            if !self.group || call.getBool("host") != true { self.deadline(60) }
            if call.getBool("host") == true {
                self.host = CBPeripheralManager(delegate:self, queue:.main)
            } else { self.central = CBCentralManager(delegate:self, queue:.main) }
            call.resolve()
        }
    }
    public func centralManagerDidUpdateState(_ manager: CBCentralManager) {
        guard manager === central else { return }
        if manager.state == .poweredOn { manager.scanForPeripherals(withServices:nil) }
        else if manager.state != .unknown { reset(true) }
    }
    public func centralManager(_ manager: CBCentralManager, didDiscover p: CBPeripheral,
                               advertisementData: [String:Any], rssi RSSI: NSNumber) {
        guard manager === central, remote == nil, devices.count < 64, !devices.values.contains(p) else { return }
        guard let advertised = advertisementData[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID],
              let value = advertised.map({$0.uuidString.uppercased()}).first(where:{
                  $0.hasPrefix(prefix) && $0.dropFirst(8) == service.uuidString.uppercased().dropFirst(8)
              }) else { return }
        let code = String(value.dropFirst(2).prefix(6))
        guard code.range(of:"^[0-9]{6}$",options:.regularExpression) != nil else { return }
        let id = UUID().uuidString
        devices[id] = p
        notifyListeners("radio", data:["type":"found","id":id,"code":code])
    }
    @objc func connect(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let p = self.devices[call.getString("id") ?? ""], self.remote == nil,
                  let manager = self.central else { call.reject("Unavailable"); return }
            manager.stopScan()
            self.remote = p
            p.delegate = self
            manager.connect(p)
            call.resolve()
        }
    }
    public func centralManager(_ manager: CBCentralManager, didConnect p: CBPeripheral) {
        if p === remote { p.discoverServices([service]) }
    }
    public func centralManager(_ manager: CBCentralManager, didFailToConnect p: CBPeripheral, error: Error?) {
        if p === remote { reset(true) }
    }
    public func centralManager(_ manager: CBCentralManager, didDisconnectPeripheral p: CBPeripheral, error: Error?) {
        if p === remote { reset(true) }
    }
    public func peripheral(_ p: CBPeripheral, didDiscoverServices error: Error?) {
        guard let s = p.services?.first(where: {$0.uuid == service}), error == nil else { reset(true); return }
        p.discoverCharacteristics([pipe], for:s)
    }
    public func peripheral(_ p: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        guard let c = service.characteristics?.first(where: {$0.uuid == pipe}), error == nil else { reset(true); return }
        input = c
        p.setNotifyValue(true, for:c)
    }
    public func peripheral(_ p: CBPeripheral, didUpdateNotificationStateFor c: CBCharacteristic, error: Error?) {
        guard error == nil, c.isNotifying else { reset(true); return }
        timer?.invalidate()
        notifyListeners("radio", data:["type":"up","central":true,"mtu":min(512,p.maximumWriteValueLength(for:.withoutResponse))])
    }
    public func peripheral(_ p: CBPeripheral, didUpdateValueFor c: CBCharacteristic, error: Error?) {
        guard error == nil, let data = c.value, c === input else { reset(true); return }
        notifyListeners("radio", data:["type":"data","data":data.base64EncodedString()])
    }
    public func peripheral(_ p: CBPeripheral, didWriteValueFor c: CBCharacteristic, error: Error?) {
        guard error == nil else { reset(true); return }
        finish()
    }
    public func peripheralManagerDidUpdateState(_ manager: CBPeripheralManager) {
        guard manager === host else { return }
        if manager.state == .poweredOn {
            let s = CBMutableService(type:service, primary:true)
            let c = CBMutableCharacteristic(type:pipe, properties:[.write,.notify], value:nil, permissions:[.writeable])
            output = c
            s.characteristics = [c]
            manager.add(s)
        } else if manager.state != .unknown { reset(true) }
    }
    public func peripheralManager(_ manager: CBPeripheralManager, didAdd s: CBService, error: Error?) {
        guard error == nil else { reset(true); return }
        if let beacon { manager.startAdvertising([CBAdvertisementDataServiceUUIDsKey:[beacon]]) }
    }
    public func peripheralManagerDidStartAdvertising(_ manager: CBPeripheralManager, error: Error?) {
        if error != nil { reset(true) }
    }
    public func peripheralManager(_ manager: CBPeripheralManager, central c: CBCentral, didSubscribeTo characteristic: CBCharacteristic) {
        guard manager === host, subscribers.count < (group ? 14 : 1), !subscribers.values.contains(c) else { return }
        if !group { manager.stopAdvertising(); timer?.invalidate() }
        let id = UUID().uuidString
        subscribers[id] = c
        notifyListeners("radio", data:["type":"up","id":id,"central":false,"mtu":min(512,c.maximumUpdateValueLength)])
    }
    private func remove(_ id: String) {
        guard let c = subscribers.removeValue(forKey:id) else { return }
        if !group { reset(true); return }
        if subscriber == c {
            timer?.invalidate()
            pending?.reject("Disconnected")
            pending = nil; queued = nil; subscriber = nil
        }
        notifyListeners("radio", data:["type":"left","id":id])
    }
    @objc func drop(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.remove(call.getString("id") ?? ""); call.resolve() }
    }
    public func peripheralManager(_ manager: CBPeripheralManager, central c: CBCentral, didUnsubscribeFrom characteristic: CBCharacteristic) {
        if manager === host, let id = subscribers.first(where:{$0.value == c})?.key { remove(id) }
    }
    public func peripheralManager(_ manager: CBPeripheralManager, didReceiveWrite requests: [CBATTRequest]) {
        guard let first = requests.first else { return }
        guard manager === host, let id = subscribers.first(where:{$0.value == first.central})?.key,
              requests.allSatisfy({$0.central == first.central && $0.characteristic.uuid == pipe && $0.offset == 0 && $0.value != nil}) else {
            manager.respond(to:first, withResult:.writeNotPermitted); return
        }
        manager.respond(to:first, withResult:.success)
        for r in requests { notifyListeners("radio", data:["type":"data","id":id,"data":r.value!.base64EncodedString()]) }
    }
    private func finish() {
        timer?.invalidate()
        pending?.resolve(); pending = nil; queued = nil; subscriber = nil
    }
    private func flush() {
        if let queued, let subscriber, let output,
           host?.updateValue(queued, for:output, onSubscribedCentrals:[subscriber]) == true { finish() }
    }
    public func peripheralManagerIsReady(toUpdateSubscribers manager: CBPeripheralManager) { flush() }
    @objc func write(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.pending == nil, let a = Data(base64Encoded:call.getString("data") ?? ""), (3...512).contains(a.count) else {
                call.reject("Unavailable"); return
            }
            self.subscriber = self.subscribers[call.getString("id") ?? ""]
            guard self.remote != nil || self.subscriber != nil else { call.reject("Disconnected"); return }
            self.pending = call
            if self.group, let id = call.getString("id"), self.subscriber != nil {
                self.timer?.invalidate()
                self.timer = Timer.scheduledTimer(withTimeInterval:8,repeats:false) { [weak self] _ in self?.remove(id) }
            } else { self.deadline(8) }
            if let p = self.remote, let c = self.input { p.writeValue(a, for:c, type:.withResponse) }
            else { self.queued = a; self.flush() }
        }
    }
}
