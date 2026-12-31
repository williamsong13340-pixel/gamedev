package com.xiaolang.werewolf;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.SocketException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** 找出"朋友的手机能连上的本机地址"。不依赖 android.*，挑选规则是纯函数，方便测试。 */
final class NetInfo {

    /** 一块网卡和它的 IPv4 地址。 */
    static final class Card {
        final String name;
        final boolean usable; // 已启用，且不是回环、点对点
        final List<String> addresses;

        Card(String name, boolean usable, List<String> addresses) {
            this.name = name;
            this.usable = usable;
            this.addresses = addresses;
        }
    }

    static final class Address {
        final String ip;
        final String kind; // hotspot、wifi 或 other

        Address(String ip, String kind) {
            this.ip = ip;
            this.kind = kind;
        }
    }

    // 移动数据、VPN 之类的网卡，朋友连不上
    private static final String[] SKIP = {
        "lo", "rmnet", "r_rmnet", "ccmni", "cc2mni", "ccemni", "v4-", "clat", "pdp", "seth", "wwan", "umts",
        "ppp", "tun", "tap", "wg", "ipsec", "dummy", "ifb", "sit", "gre", "ip6",
    };
    private static final String[] HOTSPOT = {"ap", "swlan", "softap", "wlan1", "wlan2", "wlan3"};

    private NetInfo() { }

    /** 读取这台手机现在的所有网卡。 */
    static List<Card> read() {
        List<Card> cards = new ArrayList<Card>();
        try {
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                try {
                    List<String> addresses = new ArrayList<String>();
                    for (InetAddress a : Collections.list(n.getInetAddresses())) {
                        // LinkLocal 是 169.254.x：没分到地址时临时凑的，别人连不上
                        if (a instanceof Inet4Address && !a.isLinkLocalAddress()) addresses.add(a.getHostAddress());
                    }
                    boolean usable = n.isUp() && !n.isLoopback() && !n.isPointToPoint();
                    cards.add(new Card(n.getName(), usable, addresses));
                } catch (SocketException e) {
                    // 这块网卡刚好消失了，跳过
                }
            }
        } catch (Exception e) {
            // 网络正在切换时可能整个读不到，页面过几秒会再问一次
        }
        return cards;
    }

    /**
     * 挑出有用的地址：热点最前，然后是 Wi-Fi，再是其他，Wi-Fi 直连（192.168.49.x）放最后。
     *
     * @param joined 系统说"正连着别人的 Wi-Fi"的网卡名。不在里面的 Wi-Fi 网卡，就是自己开的热点。
     *               拿不到这个信息时传 null，只按名字和地址猜。
     * @param skip   系统说是移动数据或 VPN 的网卡名
     */
    static List<Address> pick(List<Card> cards, Set<String> joined, Set<String> skip) {
        List<Address> result = new ArrayList<Address>();
        Set<String> seen = new HashSet<String>();
        for (Card card : cards) {
            if (!card.usable || skip.contains(card.name) || startsWithAny(card.name, SKIP)) continue;
            for (String ip : card.addresses) {
                String kind = kind(card.name, ip, joined);
                // 学校、公寓的 Wi-Fi 有时直接发公网地址，照样能用；来历不明的网卡有公网地址，多半是移动数据
                if (kind.equals("other") && !isPrivate(ip)) continue;
                if (seen.add(ip)) result.add(new Address(ip, kind));
            }
        }
        Collections.sort(result, new Comparator<Address>() { // 稳定排序，同类保持原来的顺序
            @Override
            public int compare(Address a, Address b) {
                return rank(a) - rank(b);
            }
        });
        return result;
    }

    static String json(int port, List<Address> addresses) {
        StringBuilder urls = new StringBuilder();
        StringBuilder names = new StringBuilder();
        for (Address a : addresses) {
            if (urls.length() > 0) {
                urls.append(',');
                names.append(',');
            }
            urls.append("\"http://").append(a.ip).append(':').append(port).append('"');
            names.append('"').append(a.kind).append('"');
        }
        return "{\"app\":true,\"port\":" + port + ",\"urls\":[" + urls + "],\"names\":[" + names + "]}";
    }

    private static String kind(String name, String ip, Set<String> joined) {
        if (joined != null && joined.contains(name)) return "wifi";
        if (ip.startsWith("192.168.49.")) return "other";
        if (startsWithAny(name, HOTSPOT) || ip.startsWith("192.168.43.")) return "hotspot";
        if (name.startsWith("wlan")) return joined == null ? "wifi" : "hotspot";
        return "other";
    }

    private static boolean isPrivate(String ip) {
        return ip.matches("(10|192\\.168|172\\.(1[6-9]|2[0-9]|3[01]))\\..*");
    }

    private static int rank(Address a) {
        if (a.ip.startsWith("192.168.49.")) return 3;
        return a.kind.equals("hotspot") ? 0 : a.kind.equals("wifi") ? 1 : 2;
    }

    private static boolean startsWithAny(String name, String[] prefixes) {
        for (String p : prefixes) {
            if (name.startsWith(p)) return true;
        }
        return false;
    }
}
