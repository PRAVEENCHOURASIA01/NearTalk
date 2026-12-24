package org.neartalk.chat;
import static org.junit.Assert.assertEquals;
import org.junit.Test;

public class PacketTest {
    @Test public void limitsAttPayload() {
        assertEquals(20, NearRadio.payload(23));
        assertEquals(182, NearRadio.payload(185));
        assertEquals(244, NearRadio.payload(247));
        assertEquals(512, NearRadio.payload(517));
    }
}
