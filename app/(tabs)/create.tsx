import { useAuth } from "@/contexts/AuthContext";
import { db, storage } from "@/firebase";
import { Image as ExpoImage } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  serverTimestamp,
} from "firebase/firestore";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function CreatePostPage() {
  const router = useRouter();
  const [inputText, setInputText] = useState("");
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const { user } = useAuth();
  const postsCollection = collection(db, "posts");
  const [authorName, setAuthorName] = useState("");
  const [authorAvatarUrl, setAuthorAvatarUrl] = useState("");

  useEffect(() => {
    if (!user?.uid) return;

    getDoc(doc(db, "users", user.uid))
      .then((snapshot) => {
        const data = snapshot.data() as
          | { nickname?: string; avatarUrl?: string }
          | undefined;
        setAuthorName(data?.nickname ?? "New User");
        setAuthorAvatarUrl(data?.avatarUrl ?? "");
      })
      .catch(() => {
        setAuthorName("New User");
        setAuthorAvatarUrl("");
      });
  }, [user?.uid]);

  const pickImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      Alert.alert("Permission needed", "Please allow media library access.");
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [4, 3],
      quality: 0.8,
    });

    if (!result.canceled && result.assets[0]?.uri) {
      setSelectedImage(result.assets[0].uri);
    }
  };

  const uploadImage = async (uri: string): Promise<string> => {
    const response = await fetch(uri);
    const blob = await response.blob();
    const filename = `posts/${Date.now()}_${Math.random().toString(36).slice(2)}.jpg`;
    const storageRef = ref(storage, filename);
    await uploadBytes(storageRef, blob);
    return getDownloadURL(storageRef);
  };

  const createPost = async () => {
    if (!user?.uid) {
      Alert.alert("Error", "Please login first.");
      return;
    }

    if (!inputText.trim() && !selectedImage) {
      Alert.alert("Error", "Please enter text or select an image.");
      return;
    }

    setUploading(true);
    try {
      let imageUrl: string | null = null;
      if (selectedImage) {
        imageUrl = await uploadImage(selectedImage);
      }

      await addDoc(postsCollection, {
        text: inputText.trim(),
        imageUrl,
        userId: user.uid,
        authorName: authorName || user.email?.split("@")[0] || "New User",
        authorAvatarUrl,
        likeCount: 0,
        commentCount: 0,
        createdAt: serverTimestamp(),
      });

      setInputText("");
      setSelectedImage(null);
      // Alert.alert("Success", "Post created.");
      router.push("/");
    } catch (error) {
      console.error("Error creating post:", error);
      Alert.alert("Error", "Failed to create post.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Create Post</Text>
        <Text style={styles.subtitle}>
          Create a new post with text or image
        </Text>
      </View>

      <View style={styles.createPostContainer}>
        <TextInput
          style={styles.input}
          placeholder="What's on your mind?"
          placeholderTextColor="#999"
          value={inputText}
          onChangeText={setInputText}
          multiline
          numberOfLines={5}
          textAlignVertical="top"
        />

        {selectedImage && (
          <View style={styles.imagePreviewContainer}>
            <ExpoImage
              source={{ uri: selectedImage }}
              style={styles.previewImage}
              contentFit="cover"
            />
            <TouchableOpacity
              style={styles.removeImageButton}
              onPress={() => setSelectedImage(null)}
            >
              <Text style={styles.removeImageText}>×</Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.buttonRow}>
          <TouchableOpacity
            onPress={pickImage}
            style={[styles.button, styles.secondaryButton]}
          >
            <Text style={styles.secondaryButtonText}>
              {selectedImage ? "Change Image" : "Add Image"}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={createPost}
            disabled={uploading}
            style={[
              styles.button,
              styles.primaryButton,
              uploading && styles.buttonDisabled,
            ]}
          >
            {uploading ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text style={styles.primaryButtonText}>Publish</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F8F8F8",
    paddingHorizontal: 16,
  },
  header: {
    marginTop: 8,
    marginBottom: 16,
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
  createPostContainer: {
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "#ECECEC",
  },
  input: {
    backgroundColor: "#F8F8F8",
    borderWidth: 1,
    borderColor: "#E5E5E7",
    borderRadius: 12,
    padding: 14,
    fontSize: 16,
    color: "#1C1C1E",
    minHeight: 110,
    maxHeight: 180,
    marginBottom: 14,
  },
  imagePreviewContainer: {
    position: "relative",
    borderRadius: 12,
    overflow: "hidden",
    marginBottom: 14,
  },
  previewImage: {
    width: "100%",
    height: 220,
  },
  removeImageButton: {
    position: "absolute",
    top: 10,
    right: 10,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0, 0, 0, 0.6)",
  },
  removeImageText: {
    color: "#fff",
    fontSize: 20,
    fontWeight: "600",
    lineHeight: 22,
  },
  buttonRow: {
    flexDirection: "row",
    gap: 10,
  },
  button: {
    flex: 1,
    borderRadius: 12,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
  },
  primaryButton: {
    backgroundColor: "#007AFF",
  },
  primaryButtonText: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "700",
  },
  secondaryButton: {
    backgroundColor: "#F2F2F7",
    borderWidth: 1,
    borderColor: "#D1D1D6",
  },
  secondaryButtonText: {
    color: "#1C1C1E",
    fontSize: 15,
    fontWeight: "600",
  },
  buttonDisabled: {
    opacity: 0.6,
  },
});
