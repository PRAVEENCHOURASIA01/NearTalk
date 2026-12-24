package org.neartalk.chat;

import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import static android.Manifest.permission.*;

// Independent peripheral while NearRadio is the upstream central.
@CapacitorPlugin(name="NearRelay", permissions={
    @Permission(alias="host",strings={BLUETOOTH_ADVERTISE,BLUETOOTH_CONNECT}),
    @Permission(alias="legacy",strings={ACCESS_COARSE_LOCATION,ACCESS_FINE_LOCATION})
})
public final class NearRelay extends NearRadio {}
