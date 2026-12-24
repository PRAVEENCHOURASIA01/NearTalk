package org.neartalk.chat;
import static org.junit.Assert.*;
import android.content.Context;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.io.InputStream;

@RunWith(AndroidJUnit4.class)
public class BundleTest {
    @Test public void offlineAssets() throws Exception {
        Context context=InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals("org.neartalk.chat",context.getPackageName());
        for(String path:new String[]{"index.html","capture.js","mark.svg"}){
            try(InputStream file=context.getAssets().open("public/"+path)){
                assertTrue(file.read()>=0);
            }
        }
    }
}
