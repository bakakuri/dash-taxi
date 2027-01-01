package online.dashtaxi.admin;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

// რა გაჩნდა და რა გაქრა წინა შემოწმების შემდეგ. პირველი პასუხი მხოლოდ საწყისი სურათია.
final class Feed {
    final List<String> added = new ArrayList<>(), removed = new ArrayList<>();
    private Set<String> seen;

    void next(Set<String> keys) {
        added.clear();
        removed.clear();
        if (seen != null) {
            for (String key : keys) if (!seen.contains(key)) added.add(key);
            for (String key : seen) if (!keys.contains(key)) removed.add(key);
        }
        seen = new LinkedHashSet<>(keys);
    }
}
