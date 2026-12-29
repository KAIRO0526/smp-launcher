package smp.modcheck.server;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Mods and their versions. A line of the packet and an entry in config.yml have the same format, "id version".
 *
 * @param versions The version of each mod, by its ID.
 */
record ModList(Map<String, String> versions) {

    /** Control characters are refused, so that a client can't write its own lines into the log. */
    private static final Pattern MOD = Pattern.compile("([a-z][a-z0-9-_]{1,63}) (\\P{Cc}{1,128})");

    private static final int MAX_NAMES = 10;

    /**
     * @throws IllegalArgumentException If one of the lines is not "id version".
     */
    static ModList parse(Collection<String> lines) {
        Map<String, String> versions = new TreeMap<>();
        for (String line : lines) {
            Matcher mod = MOD.matcher(line);
            if (!mod.matches()) {
                throw new IllegalArgumentException(line);
            }
            versions.put(mod.group(1), mod.group(2));
        }
        return new ModList(versions);
    }

    List<String> toLines() {
        return versions.entrySet().stream().map(mod -> mod.getKey() + " " + mod.getValue()).toList();
    }

    int size() {
        return versions.size();
    }

    /**
     * Compare the mods of a client with this list of allowed mods.
     *
     * @return One line for each kind of difference. Empty if both lists are the same.
     */
    List<String> describeDifferences(ModList client) {
        List<String> notAllowed = new ArrayList<>();
        List<String> otherVersion = new ArrayList<>();
        client.versions.forEach((id, version) -> {
            String allowedVersion = versions.get(id);
            if (allowedVersion == null) {
                notAllowed.add(id + " " + version);
            } else if (!allowedVersion.equals(version)) {
                otherVersion.add(id + " " + version + " (서버: " + allowedVersion + ")");
            }
        });
        List<String> missing = versions.keySet().stream().filter(id -> !client.versions.containsKey(id)).toList();

        List<String> lines = new ArrayList<>();
        addLine(lines, "허용 안 된 모드", notAllowed);
        addLine(lines, "버전이 다른 모드", otherVersion);
        addLine(lines, "빠진 모드", missing);
        return lines;
    }

    private static void addLine(List<String> lines, String label, List<String> mods) {
        if (!mods.isEmpty()) {
            String names = String.join(", ", mods.subList(0, Math.min(mods.size(), MAX_NAMES)));
            lines.add(label + ": " + names + (mods.size() > MAX_NAMES ? " 외 " + (mods.size() - MAX_NAMES) + "개" : ""));
        }
    }
}
