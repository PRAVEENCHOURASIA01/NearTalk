package org.neartalk.chat;

import android.annotation.SuppressLint;
import android.bluetooth.*;
import android.bluetooth.le.*;
import android.content.Context;
import android.net.wifi.WifiManager;
import android.os.*;
import android.util.Base64;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import java.util.*;
import static android.Manifest.permission.*;
import static android.bluetooth.BluetoothGatt.GATT_SUCCESS;

@CapacitorPlugin(name="NearRadio", permissions={
    @Permission(alias="scan",strings={BLUETOOTH_SCAN,BLUETOOTH_CONNECT}),
    @Permission(alias="host",strings={BLUETOOTH_ADVERTISE,BLUETOOTH_CONNECT}),
    @Permission(alias="legacy",strings={ACCESS_COARSE_LOCATION,ACCESS_FINE_LOCATION}),
    @Permission(alias="wifi",strings={NEARBY_WIFI_DEVICES})
})
@SuppressLint("MissingPermission")
@SuppressWarnings("deprecation")
public class NearRadio extends Plugin {
    static final UUID SERVICE=UUID.fromString("996292e1-5285-4f40-ba84-fdc37b1143fa");
    static final UUID PIPE=UUID.fromString("996292e2-5285-4f40-ba84-fdc37b1143fa");
    static final UUID CCC=UUID.fromString("00002902-0000-1000-8000-00805f9b34fb");
    final Handler main=new Handler(Looper.getMainLooper());
    final Map<String,BluetoothDevice> found=new HashMap<>();
    BluetoothLeScanner scanner;
    BluetoothLeAdvertiser advertiser;
    BluetoothGatt client;
    BluetoothGattServer server;
    BluetoothGattServerCallback peripheral;
    BluetoothGattCharacteristic pipe;
    static final class Guest {
        final String id=UUID.randomUUID().toString();
        int size=20;
        boolean subscribed;
    }
    final Map<BluetoothDevice,Guest> guests=new HashMap<>();
    UUID beacon;
    boolean group;
    BluetoothDevice writing;
    final Runnable writeTimeout=()->{
        if(writing==null)fail();else drop(writing);
    };
    void drop(BluetoothDevice d){
        Guest guest=guests.remove(d);
        if(guest==null)return;
        if(d.equals(writing))finishWrite(false);
        try{if(server!=null&&guest.subscribed)server.cancelConnection(d);}catch(Exception ignored){}
        if(!group){if(guest.subscribed)fail();return;}
        if(guest.subscribed){
            JSObject o=new JSObject();o.put("id",guest.id);event("left",o);
        }
    }
    BluetoothDevice lookup(PluginCall c){
        for(Map.Entry<BluetoothDevice,Guest> e:guests.entrySet())
            if(e.getValue().id.equals(c.getString("id")))return e.getKey();
        return null;
    }
    @PluginMethod public void drop(PluginCall c){
        main.post(()->{BluetoothDevice d=lookup(c);if(d!=null)drop(d);c.resolve();});
    }
    PluginCall pending;
    int size=20;
    boolean active;
    WifiManager.LocalOnlyHotspotReservation reservation;
    final Runnable timeout=()->fail();

    static int payload(int mtu) { return Math.min(512, Math.max(20, mtu-3)); }

    void event(String type,JSObject obj){
        obj.put("type",type);
        notifyListeners("radio",obj);
    }
    void fail(){
        if(!active)return;
        clear();
        event("down",new JSObject());
    }
    void stopDiscovery(){
        try{
            if(scanner!=null)scanner.stopScan(scan);
            if(advertiser!=null)advertiser.stopAdvertising(adv);
        }catch(Exception ignored){}
        scanner=null;advertiser=null;
    }
    void clear(){
        active=false;
        main.removeCallbacks(timeout);
        stopDiscovery();
        try{if(client!=null){client.disconnect();client.close();}}catch(Exception ignored){}
        try{if(server!=null){for(BluetoothDevice d:guests.keySet())if(guests.get(d).subscribed)server.cancelConnection(d);server.close();}}catch(Exception ignored){}
        client=null;server=null;peripheral=null;guests.clear();pipe=null;size=20;found.clear();
        finishWrite(false);
    }
    @Override protected void handleOnStop(){main.post(this::fail);}
    @Override protected void handleOnDestroy(){main.post(()->{clear();if(Build.VERSION.SDK_INT>=26&&reservation!=null)reservation.close();});}
    @PluginMethod public void stop(PluginCall c){main.post(()->{clear();c.resolve();});}
    String alias(boolean host){return Build.VERSION.SDK_INT>=31?(host?"host":"scan"):"legacy";}
    @PluginMethod public void start(PluginCall c){
        String a=alias(c.getBoolean("host",false));
        if(getPermissionState(a)!=PermissionState.GRANTED)requestPermissionForAlias(a,c,"begin");
        else begin(c);
    }
    @PermissionCallback private void begin(PluginCall c){
        main.post(()->{
            clear();
            try{
                boolean host=c.getBoolean("host",false);
                BluetoothManager manager=getContext().getSystemService(BluetoothManager.class);
                BluetoothAdapter bt=manager.getAdapter();
                if(getPermissionState(alias(host))!=PermissionState.GRANTED||bt==null||!bt.isEnabled())throw new IllegalStateException();
                group=c.getBoolean("group",false);
                String code=c.getString("code","");
                if(!code.matches("[0-9]{6}"))throw new IllegalArgumentException();
                beacon=UUID.fromString((group?"a2":"a1")+code+SERVICE.toString().substring(8));
                active=true;
                if(host){
                    advertiser=Objects.requireNonNull(bt.getBluetoothLeAdvertiser());
                    peripheral=new Peripheral();
                    server=Objects.requireNonNull(manager.openGattServer(getContext(),peripheral));
                    BluetoothGattService service=new BluetoothGattService(SERVICE,BluetoothGattService.SERVICE_TYPE_PRIMARY);
                    // Concurrent guest responses can collide in the Android GATT server.
                    // Android rooms use write commands, serialized at the client. Only
                    // encrypted application receipts count towards group delivery.
                    int properties=BluetoothGattCharacteristic.PROPERTY_WRITE|BluetoothGattCharacteristic.PROPERTY_NOTIFY;
                    if(group)properties|=BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE;
                    pipe=new BluetoothGattCharacteristic(PIPE,properties,BluetoothGattCharacteristic.PERMISSION_WRITE);
                    pipe.addDescriptor(new BluetoothGattDescriptor(CCC,BluetoothGattDescriptor.PERMISSION_WRITE));
                    service.addCharacteristic(pipe);
                    if(!server.addService(service))throw new IllegalStateException();
                }else{
                    scanner=Objects.requireNonNull(bt.getBluetoothLeScanner());
                    scanner.startScan(Collections.singletonList(new ScanFilter.Builder().setServiceUuid(new ParcelUuid(beacon),ParcelUuid.fromString("ff000000-ffff-ffff-ffff-ffffffffffff")).build()),
                        new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_BALANCED).build(),scan);
                }
                if(!host||!group)main.postDelayed(timeout,60000);
                c.resolve();
            }catch(Exception e){clear();c.reject("Bluetooth unavailable");}
        });
    }
    final ScanCallback scan=new ScanCallback(){
        @Override public void onScanFailed(int error){main.post(()->fail());}
        @Override public void onScanResult(int type,ScanResult result){
            main.post(()->{
                BluetoothDevice d=result.getDevice();
                if(scanner==null||found.containsValue(d)||found.size()>=64)return;
                ScanRecord record=result.getScanRecord();
                if(record==null||record.getServiceUuids()==null)return;
                String code=null;
                for(ParcelUuid uuid:record.getServiceUuids()){
                    String value=uuid.toString();
                    if(value.startsWith(group?"a2":"a1")&&value.substring(8).equals(SERVICE.toString().substring(8))
                       &&value.substring(2,8).matches("[0-9]{6}"))code=value.substring(2,8);
                }
                if(code==null)return;
                String id=UUID.randomUUID().toString();
                found.put(id,d);JSObject o=new JSObject();o.put("id",id);o.put("code",code);event("found",o);
            });
        }
    };
    final AdvertiseCallback adv=new AdvertiseCallback(){
        @Override public void onStartFailure(int error){main.post(()->fail());}
    };
    @PluginMethod public void connect(PluginCall c){
        main.post(()->{
            try{
                BluetoothDevice d=Objects.requireNonNull(found.get(c.getString("id")));
                if(scanner==null)throw new IllegalStateException();
                stopDiscovery();
                client=Objects.requireNonNull(d.connectGatt(getContext(),false,central,BluetoothDevice.TRANSPORT_LE));
                c.resolve();
            }catch(Exception e){fail();c.reject("Cannot connect");}
        });
    }
    void up(){
        stopDiscovery();main.removeCallbacks(timeout);
        JSObject o=new JSObject();o.put("central",true);o.put("mtu",size);event("up",o);
    }
    void received(byte[] value,String id){
        if(value==null||value.length>512){fail();return;}
        JSObject o=new JSObject();o.put("id",id);o.put("data",Base64.encodeToString(value,Base64.NO_WRAP));event("data",o);
    }
    final BluetoothGattCallback central=new BluetoothGattCallback(){
        @Override public void onConnectionStateChange(BluetoothGatt g,int status,int state){
            main.post(()->{
                if(g!=client)return;
                if(status!=0||state!=BluetoothProfile.STATE_CONNECTED){fail();return;}
                if(!g.requestMtu(247)&&!g.discoverServices())fail();
            });
        }
        @Override public void onMtuChanged(BluetoothGatt g,int mtu,int status){
            main.post(()->{if(g==client&&pipe==null){if(status==0)size=payload(mtu);if(!g.discoverServices())fail();}});
        }
        @Override public void onServicesDiscovered(BluetoothGatt g,int status){
            main.post(()->{
                if(g!=client)return;
                try{
                    pipe=g.getService(SERVICE).getCharacteristic(PIPE);
                    boolean commands=group&&(pipe.getProperties()&BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE)!=0;
                    pipe.setWriteType(commands?BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE:BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT);
                    BluetoothGattDescriptor d=pipe.getDescriptor(CCC);
                    d.setValue(BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE);
                    if(status!=0||!g.setCharacteristicNotification(pipe,true)||!g.writeDescriptor(d))fail();
                }catch(Exception e){fail();}
            });
        }
        @Override public void onDescriptorWrite(BluetoothGatt g,BluetoothGattDescriptor d,int status){
            main.post(()->{if(g==client){if(status==0)up();else fail();}});
        }
        @Override public void onCharacteristicChanged(BluetoothGatt g,BluetoothGattCharacteristic ch){
            byte[] a=ch.getValue().clone();main.post(()->{if(g==client&&PIPE.equals(ch.getUuid()))received(a,"");});
        }
        @Override public void onCharacteristicWrite(BluetoothGatt g,BluetoothGattCharacteristic ch,int status){
            main.post(()->{if(g==client)finishWrite(status==0);});
        }
    };
    final class Peripheral extends BluetoothGattServerCallback{
        @Override public void onServiceAdded(int status,BluetoothGattService service){
            main.post(()->{
                if(peripheral!=this||advertiser==null)return;
                try{
                    if(status!=0){fail();return;}
                    advertiser.startAdvertising(new AdvertiseSettings.Builder().setConnectable(true).setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_BALANCED).build(),
                      new AdvertiseData.Builder().addServiceUuid(new ParcelUuid(beacon)).setIncludeDeviceName(false).build(),adv);
                }catch(Exception e){fail();}
            });
        }
        @Override public void onConnectionStateChange(BluetoothDevice d,int status,int state){
            main.post(()->{
                if(peripheral!=this||server==null)return;
                if(state==BluetoothProfile.STATE_CONNECTED){
                    if(guests.containsKey(d))return;
                    if(guests.size()>=(group?14:1)){server.cancelConnection(d);return;}
                    Guest guest=new Guest();
                    guests.put(d,guest);
                    main.postDelayed(()->{if(guests.get(d)==guest&&!guest.subscribed)drop(d);},12000);
                }else drop(d);
            });
        }
        @Override public void onMtuChanged(BluetoothDevice d,int mtu){
            main.post(()->{if(peripheral!=this)return;Guest guest=guests.get(d);if(guest!=null)guest.size=payload(mtu);});
        }
        @Override public void onDescriptorWriteRequest(BluetoothDevice d,int id,BluetoothGattDescriptor desc,boolean prepared,boolean response,int offset,byte[] value){
            main.post(()->{
                if(peripheral!=this||server==null)return;
                Guest guest=guests.get(d);
                boolean ok=guest!=null&&CCC.equals(desc.getUuid())&&!prepared&&offset==0&&Arrays.equals(value,BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE);
                if(response)server.sendResponse(d,id,ok?GATT_SUCCESS:257,0,null);
                if(!ok){drop(d);return;}
                if(guest.subscribed)return;
                guest.subscribed=true;
                if(!group){stopDiscovery();main.removeCallbacks(timeout);}
                JSObject o=new JSObject();o.put("central",false);o.put("id",guest.id);o.put("mtu",guest.size);event("up",o);
            });
        }
        @Override public void onCharacteristicWriteRequest(BluetoothDevice d,int id,BluetoothGattCharacteristic ch,boolean prepared,boolean response,int offset,byte[] value){
            main.post(()->{
                if(peripheral!=this||server==null)return;
                Guest guest=guests.get(d);
                boolean ok=guest!=null&&guest.subscribed&&PIPE.equals(ch.getUuid())&&!prepared&&offset==0&&value.length<=512;
                if(response)server.sendResponse(d,id,ok?0:257,0,null);
                if(ok)received(value,guest.id);
            });
        }
        @Override public void onNotificationSent(BluetoothDevice d,int status){main.post(()->{if(peripheral==this&&d.equals(writing))finishWrite(status==0);});}
    }
    void finishWrite(boolean ok){
        if(pending==null)return;
        main.removeCallbacks(writeTimeout);
        PluginCall c=pending;pending=null;writing=null;
        if(ok)c.resolve();else c.reject("Delivery failed");
    }
    @PluginMethod public void write(PluginCall c){
        main.post(()->{
            try{
                byte[] data=Base64.decode(c.getString("data"),Base64.NO_WRAP);
                BluetoothDevice target=lookup(c);
                Guest guest=guests.get(target);
                if(pending!=null||pipe==null||(client==null&&(guest==null||!guest.subscribed))||
                    data.length>(guest==null?size:guest.size)){c.reject("Unavailable");return;}
                pending=c;writing=target;pipe.setValue(data);main.postDelayed(writeTimeout,8000);
                if(!(client!=null?client.writeCharacteristic(pipe):server.notifyCharacteristicChanged(target,pipe,false)))finishWrite(false);
            }catch(Exception e){if(pending==c)finishWrite(false);else c.reject("Unavailable");}
        });
    }
    String wifiAlias(){return Build.VERSION.SDK_INT>=33?"wifi":"legacy";}
    @PluginMethod public void hotspot(PluginCall c){
        if(Build.VERSION.SDK_INT<26){c.reject("Unavailable");return;}
        if(getPermissionState(wifiAlias())!=PermissionState.GRANTED)requestPermissionForAlias(wifiAlias(),c,"createHotspot");
        else createHotspot(c);
    }
    @PermissionCallback @SuppressLint("NewApi") private void createHotspot(PluginCall c){
        try{
            WifiManager wifi=(WifiManager)getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            wifi.startLocalOnlyHotspot(new WifiManager.LocalOnlyHotspotCallback(){
                @Override public void onStarted(WifiManager.LocalOnlyHotspotReservation r){
                    String ssid,password;
                    if(Build.VERSION.SDK_INT>=30){ssid=r.getSoftApConfiguration().getSsid();password=r.getSoftApConfiguration().getPassphrase();}
                    else{ssid=r.getWifiConfiguration().SSID;password=r.getWifiConfiguration().preSharedKey;}
                    if(ssid==null||password==null){r.close();c.reject("Unavailable");return;}
                    reservation=r;JSObject o=new JSObject();o.put("ssid",ssid);o.put("password",password);c.resolve(o);
                }
                @Override public void onFailed(int reason){c.reject("Unavailable");}
                @Override public void onStopped(){reservation=null;event("hotspotEnded",new JSObject());}
            },main);
        }catch(Exception e){c.reject("Unavailable");}
    }
    @PluginMethod public void stopHotspot(PluginCall c){
        main.post(()->{if(Build.VERSION.SDK_INT>=26&&reservation!=null)reservation.close();reservation=null;c.resolve();});
    }
}
