package org.neartalk.chat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override protected void onCreate(android.os.Bundle state) {
        registerPlugin(NearRadio.class);
        registerPlugin(NearRelay.class);
        super.onCreate(state);
    }
}
