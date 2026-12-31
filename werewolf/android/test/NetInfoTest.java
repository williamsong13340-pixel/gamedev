package com.xiaolang.werewolf;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** 用假的网卡列表检查 NetInfo 的挑选规则。 */
public final class NetInfoTest {

    private static int failures;

    public static void main(String[] args) {
        // 只开热点（Android 10 及更早，热点就在 wlan0 上，地址固定）
        check("旧手机开热点", set(), "hotspot 192.168.43.1",
                card("lo", false, "127.0.0.1"), card("wlan0", true, "192.168.43.1"), card("rmnet_data0", true, "10.21.3.4"));
        // Android 11 起热点地址是随机的，还可能在 10.x；这时靠系统说"没连着别人的 Wi-Fi"来认出热点
        check("新手机开热点，网卡是 wlan0", set(), "hotspot 10.148.22.7", card("wlan0", true, "10.148.22.7"));
        check("同时连 Wi-Fi 和开热点", set("wlan0"), "hotspot 10.60.1.9|wifi 192.168.1.23",
                card("wlan0", true, "192.168.1.23"), card("wlan2", true, "10.60.1.9"));
        check("三星", set("wlan0"), "hotspot 192.168.210.5|wifi 192.168.1.23",
                card("wlan0", true, "192.168.1.23"), card("swlan0", true, "192.168.210.5"));
        check("双频热点", set("wlan0"), "hotspot 10.9.8.7|wifi 172.20.10.3",
                card("wlan0", true, "172.20.10.3"), card("ap_br_wlan2", true, "10.9.8.7"));
        check("连着朋友的热点", set("wlan0"), "wifi 192.168.43.77", card("wlan0", true, "192.168.43.77"));
        check("只连 Wi-Fi，问不到系统", null, "wifi 192.168.0.8", card("wlan0", true, "192.168.0.8"));
        check("问不到系统，按名字猜", null, "hotspot 10.60.1.9|wifi 192.168.0.8",
                card("wlan0", true, "192.168.0.8"), card("ap0", true, "10.60.1.9"));
        check("移动数据和 VPN 都不要", set(), "",
                card("rmnet_data2", true, "10.1.1.1"), card("rmnet_ipa0", true, "10.1.1.2"), card("ccmni1", true, "10.1.1.3"),
                card("v4-rmnet_data0", true, "192.168.1.9"), card("tun0", true, "10.8.0.2"), card("ppp0", true, "10.7.0.2"),
                card("clat4", true, "10.1.1.4"), card("seth_lte0", true, "10.1.1.5"));
        check("系统说是移动数据的怪名字", set(), "", card("qmapmux0.0", true, "10.1.1.1"));
        check("没启用的不要", set(), "", card("wlan1", false, "192.168.43.1"));
        check("Wi-Fi 直连放最后", set("wlan0"), "hotspot 10.5.5.5|wifi 192.168.1.2|other 192.168.42.129|other 192.168.49.1",
                card("p2p-wlan0-0", true, "192.168.49.1"), card("rndis0", true, "192.168.42.129"),
                card("wlan0", true, "192.168.1.2"), card("wlan1", true, "10.5.5.5"));
        check("第二块 Wi-Fi 网卡也是连别人的", set("wlan0", "wlan1"), "wifi 192.168.1.2|wifi 192.168.5.2",
                card("wlan0", true, "192.168.1.2"), card("wlan1", true, "192.168.5.2"));
        check("学校的 Wi-Fi 发公网地址", set("wlan0"), "wifi 100.64.3.9", card("wlan0", true, "100.64.3.9"));
        check("学校的 Wi-Fi，问不到系统", null, "wifi 18.29.1.7", card("wlan0", true, "18.29.1.7"));
        check("名字奇怪但系统说是 Wi-Fi", set("mlan0"), "wifi 128.2.3.4", card("mlan0", true, "128.2.3.4"));
        check("来历不明的网卡只要内网地址", set(),
                "other 10.0.0.2|other 172.16.0.2|other 172.31.255.2|other 192.168.7.2",
                card("eth0", true, "10.0.0.2", "172.16.0.2", "172.31.255.2", "192.168.7.2",
                        "172.15.0.2", "172.32.0.2", "100.64.3.9", "8.8.8.8", "192.169.1.1", "110.1.1.1"));
        check("重复的地址只留一个", set(), "hotspot 10.5.5.5", card("wlan1", true, "10.5.5.5"), card("br0", true, "10.5.5.5"));
        check("什么网络都没有", set(), "");

        String json = NetInfo.json(8081, pick(set("wlan0"), card("wlan0", true, "192.168.1.2"), card("ap0", true, "10.5.5.5")));
        same("JSON", "{\"app\":true,\"port\":8081,\"urls\":[\"http://10.5.5.5:8081\",\"http://192.168.1.2:8081\"],"
                + "\"names\":[\"hotspot\",\"wifi\"]}", json);
        same("空 JSON", "{\"app\":true,\"port\":8080,\"urls\":[],\"names\":[]}",
                NetInfo.json(8080, Collections.<NetInfo.Address>emptyList()));

        System.out.println(failures == 0 ? "NetInfo：全部通过" : "NetInfo：" + failures + " 项失败");
        System.exit(failures == 0 ? 0 : 1);
    }

    private static NetInfo.Card card(String name, boolean usable, String... ips) {
        return new NetInfo.Card(name, usable, Arrays.asList(ips));
    }

    private static Set<String> set(String... names) {
        return new HashSet<String>(Arrays.asList(names));
    }

    private static List<NetInfo.Address> pick(Set<String> joined, NetInfo.Card... cards) {
        return NetInfo.pick(Arrays.asList(cards), joined, set("qmapmux0.0"));
    }

    private static void check(String what, Set<String> joined, String expected, NetInfo.Card... cards) {
        List<String> got = new ArrayList<String>();
        for (NetInfo.Address a : pick(joined, cards)) got.add(a.kind + " " + a.ip);
        same(what, expected, String.join("|", got));
    }

    private static void same(String what, String expected, String got) {
        if (expected.equals(got)) return;
        failures++;
        System.out.println("失败 " + what + "\n  应为 " + expected + "\n  实际 " + got);
    }
}
