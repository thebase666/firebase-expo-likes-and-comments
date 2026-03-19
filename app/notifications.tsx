import { useAuth } from "@/contexts/AuthContext";
import { db } from "@/firebase";
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  updateDoc,
} from "firebase/firestore";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type NotificationItem = {
  id: string;
  type?: "like" | "comment";
  actorName?: string;
  postId?: string;
  commentText?: string;
  read?: boolean;
  createdAt?: unknown;
};

function formatNotificationText(n: NotificationItem): string {
  const actor = n.actorName ?? "Someone";
  if (n.type === "comment") {
    const text = n.commentText ? `"${n.commentText}"` : "";
    return `💬 ${actor} commented: ${text}`.trim();
  }
  return `❤️ ${actor} liked your post`;
}

export default function NotificationsPage() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);

  const fetchNotifications = useCallback(async () => {
    if (!user?.uid) return;
    const snapshot = await getDocs(
      query(
        collection(db, "users", user.uid, "notifications"),
        orderBy("createdAt", "desc"),
        limit(50),
      ),
    );

    const next = snapshot.docs.map((d) => ({
      id: d.id,
      ...d.data(),
    })) as NotificationItem[];
    setItems(next);
  }, [user?.uid]);

  useEffect(() => {
    if (!user?.uid) {
      setItems([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    void fetchNotifications().finally(() => setLoading(false));
  }, [fetchNotifications, user?.uid]);

  const markRead = useCallback(
    async (id: string) => {
      if (!user?.uid) return;
      setItems((prev) =>
        prev.map((n) => (n.id === id ? { ...n, read: true } : n)),
      );
      try {
        await updateDoc(doc(db, "users", user.uid, "notifications", id), {
          read: true,
        });
      } catch {
        // best-effort; keep UI read state
      }
    },
    [user?.uid],
  );

  const handleRefresh = useCallback(async () => {
    if (!user?.uid) return;
    setRefreshing(true);
    try {
      await fetchNotifications();
    } finally {
      setRefreshing(false);
    }
  }, [fetchNotifications, user?.uid]);

  if (loading) {
    return (
      <SafeAreaView style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#007AFF" />
        <Text style={styles.loadingText}>Loading notifications...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Notifications</Text>
        <Text style={styles.subtitle}>Tap to mark as read</Text>
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        refreshing={refreshing}
        onRefresh={handleRefresh}
        contentContainerStyle={styles.content}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyText}>No notifications</Text>
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => markRead(item.id)}
            style={[
              styles.row,
              { opacity: item.read ? 0.5 : 1 },
            ]}
          >
            <Text style={styles.rowText}>{formatNotificationText(item)}</Text>
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F8F8F8",
    paddingHorizontal: 16,
  },
  centerContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#fff",
    gap: 10,
  },
  loadingText: {
    fontSize: 15,
    color: "#666",
  },
  header: {
    marginTop: 8,
    marginBottom: 12,
  },
  title: {
    fontSize: 30,
    fontWeight: "700",
    color: "#1C1C1E",
  },
  subtitle: {
    marginTop: 4,
    fontSize: 14,
    color: "#8E8E93",
  },
  content: {
    paddingBottom: 24,
  },
  separator: {
    height: 10,
  },
  row: {
    backgroundColor: "#fff",
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: "#ECECEC",
  },
  rowText: {
    fontSize: 15,
    color: "#111",
    fontWeight: "600",
  },
  emptyContainer: {
    marginTop: 24,
    alignItems: "center",
  },
  emptyText: {
    color: "#1C1C1E",
    fontSize: 16,
    fontWeight: "700",
  },
});

