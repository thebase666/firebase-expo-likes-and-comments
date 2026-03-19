import { useAuth } from "@/contexts/AuthContext";
import { db } from "@/firebase";
import { Image as ExpoImage } from "expo-image";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
} from "firebase/firestore";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

const PLACEHOLDER_AVATAR =
  "https://images.unsplash.com/photo-1633332755192-727a05c4013d?auto=format&fit=crop&w=200&q=80";

export type UserProfile = {
  nickname?: string;
  avatarUrl?: string;
};

export type Post = {
  id: string;
  text?: string;
  imageUrl?: string | null;
  userId: string;
  authorName?: string;
  authorAvatarUrl?: string;
  likeCount?: number;
  commentCount?: number;
  createdAt?: Timestamp;
};

export type Comment = {
  id: string;
  text: string;
  userId: string;
  authorName?: string;
  authorAvatarUrl?: string;
  createdAt?: Timestamp;
};

type PostItemProps = {
  post: Post;
  profile: UserProfile | null;
  isLiked: boolean;
  onToggleLike: (postId: string) => void;
  isLikeProcessing?: boolean;
};

export function PostItem({
  post,
  profile,
  isLiked,
  onToggleLike,
  isLikeProcessing,
}: PostItemProps) {
  const { user } = useAuth();
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);

  const formatTimeAgo = useCallback((timestamp?: Timestamp) => {
    if (!timestamp) return "just now";

    const seconds = Math.floor((Date.now() - timestamp.toMillis()) / 1000);
    if (seconds < 10) return "just now";
    if (seconds < 60) return `${seconds}s ago`;

    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;

    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;

    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d ago`;
    const date = timestamp.toDate();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
      date.getDate(),
    ).padStart(2, "0")}`;
  }, []);

  const commentsCount = post.commentCount ?? 0;

  const loadComments = useCallback(async () => {
    if (!user?.uid) return;
    setComments(null);
    try {
      const snapshot = await getDocs(
        query(
          collection(db, "posts", post.id, "comments"),
          orderBy("createdAt", "asc"),
        ),
      );
      const next = snapshot.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      })) as Comment[];
      setComments(next);
    } catch (error) {
      console.error("Error loading comments:", error);
      Alert.alert("Error", "Failed to load comments.");
      setComments([]);
    } finally {
    }
  }, [post.id, user?.uid]);

  const toggleComments = useCallback(async () => {
    const next = !open;
    setOpen(next);
    if (next && comments === null) {
      await loadComments();
    }
  }, [comments, loadComments, open]);

  const submitComment = useCallback(async () => {
    if (!user?.uid || submitting) return;
    const text = draft.trim();
    if (!text) return;

    setSubmitting(true);
    setDraft("");
    try {
      await addDoc(collection(db, "posts", post.id, "comments"), {
        text,
        userId: user.uid,
        authorName: profile?.nickname || "New User",
        authorAvatarUrl: profile?.avatarUrl || "",
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, "posts", post.id), {
        commentCount: increment(1),
      });

      if (post.userId !== user.uid) {
        await addDoc(collection(db, "users", post.userId, "notifications"), {
          type: "comment",
          actorId: user.uid,
          actorName: profile?.nickname ?? "Someone",
          postId: post.id,
          commentText: text,
          read: false,
          createdAt: serverTimestamp(),
        });
      }
      await loadComments();
    } catch (error) {
      console.error("Error creating comment:", error);
      setDraft(text);
      Alert.alert("Error", "Failed to publish comment.");
    } finally {
      setSubmitting(false);
    }
  }, [
    draft,
    loadComments,
    post.id,
    profile?.avatarUrl,
    profile?.nickname,
    submitting,
    user?.uid,
  ]);

  const deleteComment = useCallback(
    (commentId: string, commentUserId: string) => {
      if (!user?.uid || commentUserId !== user.uid) return;

      const targetKey = `${post.id}_${commentId}`;
      if (deletingKey === targetKey) return;

      Alert.alert(
        "Delete comment",
        "Are you sure you want to delete this comment?",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Delete",
            style: "destructive",
            onPress: async () => {
              try {
                setDeletingKey(targetKey);
                setComments((prev) =>
                  prev ? prev.filter((c) => c.id !== commentId) : prev,
                );
                await deleteDoc(
                  doc(db, "posts", post.id, "comments", commentId),
                );
                await updateDoc(doc(db, "posts", post.id), {
                  commentCount: increment(-1),
                });
                // await loadComments();
              } catch (error) {
                console.error("Error deleting comment:", error);
                await loadComments();
                Alert.alert("Error", "Failed to delete comment.");
              } finally {
                setDeletingKey(null);
              }
            },
          },
        ],
      );
    },
    [deletingKey, loadComments, post.id, user?.uid],
  );

  return (
    <View style={styles.postCard}>
      <View style={styles.postHeader}>
        <ExpoImage
          source={{ uri: post.authorAvatarUrl || PLACEHOLDER_AVATAR }}
          style={styles.avatar}
          contentFit="cover"
        />
        <View style={styles.userBlock}>
          <Text style={styles.authorName}>
            {post.authorName || "Unknown User"}
          </Text>
          <Text style={styles.metaText}>{formatTimeAgo(post.createdAt)}</Text>
        </View>
      </View>

      {!!post.imageUrl && (
        <ExpoImage
          source={{ uri: post.imageUrl }}
          style={styles.postImage}
          contentFit="cover"
        />
      )}
      {!!post.text && <Text style={styles.postText}>{post.text}</Text>}

      <View style={styles.actionRow}>
        <TouchableOpacity
          style={styles.likeButton}
          onPress={() => onToggleLike(post.id)}
          disabled={!!isLikeProcessing}
        >
          <Text
            style={[styles.likeButtonText, isLiked && styles.likedButtonText]}
          >
            {isLiked ? "♥" : "♡"} {post.likeCount ?? 0}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.commentToggleButton}
          onPress={toggleComments}
        >
          <Text style={styles.commentToggleText}>
            {open ? "Hide comments" : "Comments"} · {commentsCount}
          </Text>
        </TouchableOpacity>
      </View>

      {open && (
        <View style={styles.commentSection}>
          {comments === null && (
            <ActivityIndicator size="small" color="#007AFF" />
          )}

          {(comments ?? []).map((comment) => {
            const isMyComment = comment.userId === user?.uid;
            const isDeleting = deletingKey === `${post.id}_${comment.id}`;

            return (
              <View key={comment.id} style={styles.commentItem}>
                <ExpoImage
                  source={{
                    uri: comment.authorAvatarUrl || PLACEHOLDER_AVATAR,
                  }}
                  style={styles.commentAvatar}
                  contentFit="cover"
                />
                <View style={styles.commentContent}>
                  <View style={styles.commentMetaRow}>
                    <View style={styles.commentAuthorRow}>
                      <Text style={styles.commentAuthor}>
                        {comment.authorName || "Unknown User"}
                      </Text>
                      {isMyComment && (
                        <View style={styles.myCommentBadge}>
                          <Text style={styles.myCommentBadgeText}>You</Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.commentTime}>
                      {formatTimeAgo(comment.createdAt)}
                    </Text>
                  </View>

                  <Text style={styles.commentText}>{comment.text}</Text>

                  {isMyComment && (
                    <TouchableOpacity
                      style={styles.deleteCommentButton}
                      disabled={isDeleting}
                      onPress={() => deleteComment(comment.id, comment.userId)}
                    >
                      <Text style={styles.deleteCommentText}>
                        {isDeleting ? "Deleting..." : "Delete"}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            );
          })}

          {(comments ?? []).length === 0 && comments !== null && (
            <Text style={styles.commentEmptyText}>
              No comments yet. Be the first one.
            </Text>
          )}

          <View style={styles.commentInputRow}>
            <TextInput
              style={styles.commentInput}
              value={draft}
              onChangeText={setDraft}
              placeholder="Write a comment..."
              placeholderTextColor="#999"
              onSubmitEditing={submitComment}
              returnKeyType="send"
            />
            <TouchableOpacity
              style={[
                styles.sendCommentButton,
                (submitting || !draft.trim()) && styles.buttonDisabled,
              ]}
              onPress={submitComment}
              disabled={submitting || !draft.trim()}
            >
              <Text style={styles.sendCommentButtonText}>Send</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  postCard: {
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#ECECEC",
    padding: 12,
  },
  postHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 10,
    gap: 10,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#E5E5E7",
  },
  userBlock: {
    flex: 1,
  },
  authorName: {
    fontSize: 14,
    color: "#111",
    fontWeight: "700",
  },
  metaText: {
    fontSize: 13,
    color: "#8E8E93",
  },
  postText: {
    marginTop: 4,
    fontSize: 16,
    color: "#111",
    lineHeight: 22,
  },
  postImage: {
    width: "100%",
    height: 200,
    borderRadius: 10,
    marginTop: 8,
    marginBottom: 6,
    backgroundColor: "#eee",
  },
  actionRow: {
    marginTop: 8,
    flexDirection: "row",
    gap: 8,
  },
  likeButton: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: "#F2F2F7",
  },
  likeButtonText: {
    fontSize: 14,
    color: "#333",
    fontWeight: "600",
  },
  likedButtonText: {
    color: "#E5484D",
  },
  commentToggleButton: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: "#F2F2F7",
  },
  commentToggleText: {
    fontSize: 14,
    color: "#333",
    fontWeight: "600",
  },
  commentSection: {
    marginTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#EEE",
    paddingTop: 12,
    paddingHorizontal: 4,
    gap: 8,
  },
  commentItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  commentAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#E5E5E7",
  },
  commentContent: {
    flex: 1,
    backgroundColor: "#F7F7F9",
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  commentMetaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    marginBottom: 4,
  },
  commentAuthorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flex: 1,
  },
  myCommentBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: "#E8F1FF",
  },
  myCommentBadgeText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#007AFF",
  },
  commentAuthor: {
    fontSize: 13,
    fontWeight: "700",
    color: "#111",
    flexShrink: 1,
  },
  commentTime: {
    fontSize: 12,
    color: "#8E8E93",
  },
  commentText: {
    fontSize: 14,
    lineHeight: 20,
    color: "#222",
  },
  deleteCommentButton: {
    alignSelf: "flex-end",
    marginTop: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  deleteCommentText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#E5484D",
  },
  commentEmptyText: {
    fontSize: 13,
    color: "#8E8E93",
    paddingHorizontal: 4,
  },
  commentInputRow: {
    marginTop: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#F4F5F7",
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 6,
  },
  commentInput: {
    flex: 1,
    minHeight: 38,
    borderWidth: 0,
    borderRadius: 999,
    paddingHorizontal: 14,
    fontSize: 14,
    color: "#111",
    backgroundColor: "transparent",
  },
  sendCommentButton: {
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: "#007AFF",
    alignItems: "center",
    justifyContent: "center",
  },
  sendCommentButtonText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "700",
  },
  buttonDisabled: {
    opacity: 0.6,
  },
});
