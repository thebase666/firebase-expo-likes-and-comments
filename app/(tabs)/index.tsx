import { Post, PostItem, UserProfile } from "@/components/posts/PostItem";
import { useAuth } from "@/contexts/AuthContext";
import { db } from "@/firebase";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function PostsPage() {
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [likedPostIds, setLikedPostIds] = useState<Set<string>>(new Set());
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [processingLikePostId, setProcessingLikePostId] = useState<
    string | null
  >(null);
  const { user } = useAuth();
  const fetchPosts = useCallback(async () => {
    try {
      const postsQuery = query(
        collection(db, "posts"),
        orderBy("createdAt", "desc"),
        limit(50),
      );
      const snapshot = await getDocs(postsQuery);
      const postsData = snapshot.docs.map((postDoc) => ({
        id: postDoc.id,
        ...postDoc.data(),
      })) as Post[];
      setPosts(
        postsData.map((p) => ({
          ...p,
          // likeCount: p.likeCount ?? 0, //有了
        })),
      );
    } catch (error) {
      console.error("Error fetching posts:", error);
      Alert.alert("Error", "Failed to refresh posts.");
    }
  }, []);

  const fetchLikes = useCallback(async () => {
    if (!user?.uid) return;

    try {
      const snapshot = await getDocs(
        collection(db, "users", user.uid, "likes"),
      );
      const liked = new Set<string>();
      snapshot.forEach((d) => liked.add(d.id));
      setLikedPostIds(liked);
    } catch (error) {
      console.error("Error fetching likes:", error);
    }
  }, [user?.uid]); // one query to get all liked posts ids
  // two queries to get all posts and all liked posts ids

  useEffect(() => {
    if (!user?.uid) {
      setProfile(null);
      return;
    }

    void getDoc(doc(db, "users", user.uid))
      .then((snap) => {
        const data = snap.data() as UserProfile | undefined;
        setProfile(data ?? null);
      })
      .catch(() => {
        setProfile(null);
      });
  }, [user?.uid]);

  useEffect(() => {
    if (!user?.uid) {
      setLoading(false);
      setLikedPostIds(new Set());
      return;
    }

    setLoading(true);
    void Promise.all([fetchPosts(), fetchLikes()]).finally(() => {
      setLoading(false);
    });
  }, [fetchLikes, fetchPosts, user?.uid]);

  const handleRefresh = useCallback(async () => {
    if (!user?.uid) return;

    setRefreshing(true);
    try {
      await Promise.all([fetchPosts(), fetchLikes()]);
    } finally {
      setRefreshing(false);
    }
  }, [fetchLikes, fetchPosts, user?.uid]);

  const toggleLike = useCallback(
    async (postId: string) => {
      if (!user?.uid || processingLikePostId === postId) return;

      // optimistic update ui for this post
      const currentlyLiked = likedPostIds.has(postId);
      setProcessingLikePostId(postId);
      setLikedPostIds((prev) => {
        const next = new Set(prev);
        if (currentlyLiked) next.delete(postId);
        else next.add(postId);
        return next;
      });

      // optimistic update  likecount
      setPosts((prev) =>
        prev.map((post) =>
          post.id === postId
            ? {
                ...post,
                likeCount: Math.max(
                  0,
                  (post.likeCount ?? 0) + (currentlyLiked ? -1 : 1),
                ),
              }
            : post,
        ),
      );

      // write into firestore
      try {
        const likeRef = doc(db, "users", user.uid, "likes", postId);
        const postRef = doc(db, "posts", postId);
        if (currentlyLiked) {
          await deleteDoc(likeRef);
          await updateDoc(postRef, { likeCount: increment(-1) });
        } else {
          await setDoc(likeRef, {
            postId,
            createdAt: serverTimestamp(),
          });
          await updateDoc(postRef, { likeCount: increment(1) });
        }
      } catch (error) {
        console.error("Error toggling like:", error);
        setLikedPostIds((prev) => {
          const next = new Set(prev);
          if (currentlyLiked) next.add(postId);
          else next.delete(postId);
          return next;
        });
        setPosts((prev) =>
          prev.map((post) =>
            post.id === postId
              ? {
                  ...post,
                  likeCount: Math.max(
                    0,
                    (post.likeCount ?? 0) + (currentlyLiked ? 1 : -1),
                  ),
                }
              : post,
          ),
        );
        Alert.alert("Error", "Failed to update like.");
      } finally {
        setProcessingLikePostId(null);
      }
    },
    [likedPostIds, processingLikePostId, user?.uid],
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#007AFF" />
        <Text style={styles.loadingText}>Loading all posts...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>All Posts</Text>
        <Text style={styles.subtitle}>Pull down to refresh</Text>
      </View>

      <FlatList
        data={posts}
        keyExtractor={(item) => item.id}
        refreshing={refreshing}
        onRefresh={handleRefresh}
        contentContainerStyle={styles.content}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyText}>No posts yet</Text>
            <Text style={styles.emptyHint}>
              Create a post and come back here.
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <PostItem
            post={item}
            profile={profile}
            isLiked={likedPostIds.has(item.id)}
            onToggleLike={toggleLike}
            isLikeProcessing={processingLikePostId === item.id}
          />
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
  emptyContainer: {
    marginTop: 24,
    alignItems: "center",
  },
  emptyText: {
    color: "#1C1C1E",
    fontSize: 18,
    fontWeight: "700",
  },
  emptyHint: {
    marginTop: 6,
    color: "#8E8E93",
    fontSize: 14,
  },
});
