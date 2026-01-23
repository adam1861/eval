import { useState, useRef, useCallback, useEffect } from "react";
import { Camera, Upload, Trash2, X, Check, RotateCw, Loader2 } from "lucide-react";
import { Button } from "./Button";
import { useToast } from "./Toast";
import { api, apiUrl } from "../utils/api";
import { useAuth } from "../auth/AuthContext";

interface ProfilePhotoManagerProps {
  currentPhotoUrl?: string;
  userName: string;
  onPhotoChange?: (newPhotoUrl: string) => void;
}

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];

export function ProfilePhotoManager({ currentPhotoUrl, userName, onPhotoChange }: ProfilePhotoManagerProps) {
  const { refresh } = useAuth();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const [isEditing, setIsEditing] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [imageError, setImageError] = useState(false);
  
  // Simple rotation state for preview editing.
  const [rotation, setRotation] = useState(0);

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate file type.
    if (!ALLOWED_TYPES.includes(file.type)) {
      showToast("Invalid file type. Please upload a JPEG, PNG, GIF, or WebP image.", "error");
      return;
    }

    // Validate file size.
    if (file.size > MAX_FILE_SIZE) {
      showToast("File too large. Maximum size is 5MB.", "error");
      return;
    }

    setSelectedFile(file);
    const reader = new FileReader();
    reader.onload = (ev) => {
      setPreviewUrl(ev.target?.result as string);
      setIsEditing(true);
      setRotation(0);
    };
    reader.readAsDataURL(file);

    // Reset the input so the same file can be selected again.
    e.target.value = "";
  }, [showToast]);

  const handleUpload = async () => {
    if (!selectedFile) return;

    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);

      const token = localStorage.getItem("EFAIX.access_token") || "";
      const response = await fetch(apiUrl("/api/auth/me/photo"), {
        method: "POST",
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.detail || `Upload failed: ${response.status}`);
      }

      const data = await response.json();
      showToast("Profile photo updated successfully!", "success");

      // Keep the UI consistent even before the auth refresh finishes.
      // (AuthContext uses this cache for fast initial render.)
      try {
        localStorage.setItem("EFAIX.user_photo_url", String(data.photo_url || ""));
      } catch {}
      
      // Clear editing state.
      setIsEditing(false);
      setPreviewUrl(null);
      setSelectedFile(null);
      setRotation(0);
      setImageError(false);
      
      // Refresh auth context to update photo URL.
      await refresh();
      
      if (onPhotoChange && data.photo_url) {
        onPhotoChange(data.photo_url);
      }
    } catch (err: any) {
      showToast(err?.message || "Failed to upload photo", "error");
    } finally {
      setIsUploading(false);
    }
  };

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await api("/api/auth/me/photo", { method: "DELETE" });
      showToast("Profile photo removed successfully!", "success");
      setShowDeleteConfirm(false);
      setImageError(true); // Force show initials immediately
      
      // Clear cached photo URL immediately so UI updates right away
      try {
        localStorage.setItem("EFAIX.user_photo_url", "");
      } catch {}
      
      // Refresh auth context to get updated user data
      await refresh();
      
      if (onPhotoChange) {
        onPhotoChange("");
      }
    } catch (err: any) {
      showToast(err?.message || "Failed to delete photo", "error");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleCancel = () => {
    setIsEditing(false);
    setPreviewUrl(null);
    setSelectedFile(null);
    setRotation(0);
  };

  const handleRotate = () => {
    setRotation((prev) => (prev + 90) % 360);
  };

  const triggerFileInput = () => {
    fileInputRef.current?.click();
  };

  const getInitials = () => {
    return userName
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2) || "U";
  };

  const displayUrl = previewUrl || (currentPhotoUrl && currentPhotoUrl.trim() ? currentPhotoUrl : null);

  // Reset image error when URL changes, but only if URL is valid
  useEffect(() => {
    if (displayUrl && displayUrl.trim()) {
      setImageError(false);
    } else {
      // If no URL or empty URL, show initials
      setImageError(true);
    }
  }, [displayUrl]);

  const handleImageError = () => {
    setImageError(true);
    // Clear the invalid photo URL from cache if it fails to load
    if (currentPhotoUrl && !previewUrl) {
      try {
        localStorage.setItem("EFAIX.user_photo_url", "");
      } catch {}
    }
  };

  const handleImageLoad = () => {
    setImageError(false);
  };

  return (
    <div className="space-y-4">
      <h3 className="text-lg font-semibold">Profile Photo</h3>
      <p className="text-sm text-[#9CA3AF]">
        Upload a photo to personalize your profile. Supported formats: JPEG, PNG, GIF, WebP. Max size: 5MB.
      </p>

      <div className="flex items-start gap-6">
        {/* Photo Preview */}
        <div className="relative flex-none">
          <div 
            className="w-[160px] h-[160px] md:w-[200px] md:h-[200px] rounded-full overflow-hidden border-4 border-[#1865c1]/20 bg-[#1865c1] flex items-center justify-center"
            style={{ 
              transform: isEditing && previewUrl ? `rotate(${rotation}deg)` : undefined,
              transition: "transform 0.3s ease",
            }}
          >
            {displayUrl && displayUrl.trim() && !imageError ? (
              <img
                key={displayUrl}
                src={displayUrl}
                alt="Profile"
                className="w-full h-full object-cover"
                onError={handleImageError}
                onLoad={handleImageLoad}
              />
            ) : (
              <span className="text-4xl md:text-5xl font-bold text-white">
                {getInitials()}
              </span>
            )}
          </div>
          
          {/* Upload Overlay on hover */}
          {!isEditing && (
            <button
              onClick={triggerFileInput}
              className="absolute inset-0 rounded-full bg-black/50 opacity-0 hover:opacity-100 transition-opacity flex items-center justify-center cursor-pointer"
              aria-label="Change photo"
            >
              <Camera className="w-8 h-8 md:w-10 md:h-10 text-white" />
            </button>
          )}
        </div>

        {/* Controls */}
        <div className="flex-1 space-y-3">
          {isEditing && previewUrl ? (
            <>
              {/* Editing controls */}
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleRotate}
                  disabled={isUploading}
                >
                  <RotateCw size={16} className="mr-1" />
                  Rotate
                </Button>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleUpload}
                  disabled={isUploading}
                >
                  {isUploading ? (
                    <>
                      <Loader2 size={16} className="mr-1 animate-spin" />
                      Uploading...
                    </>
                  ) : (
                    <>
                      <Check size={16} className="mr-1" />
                      Save Photo
                    </>
                  )}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleCancel}
                  disabled={isUploading}
                >
                  <X size={16} className="mr-1" />
                  Cancel
                </Button>
              </div>
            </>
          ) : (
            <>
              {/* Default controls */}
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={triggerFileInput}
                >
                  <Upload size={16} className="mr-1" />
                  {currentPhotoUrl ? "Change Photo" : "Upload Photo"}
                </Button>
                
                {currentPhotoUrl && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setShowDeleteConfirm(true)}
                    className="text-[#EF4444] hover:bg-[#EF4444]/10"
                  >
                    <Trash2 size={16} className="mr-1" />
                    Remove
                  </Button>
                )}
              </div>

              <p className="text-xs text-[#9CA3AF]">
                Click on the photo or use the button to upload a new image.
              </p>
            </>
          )}
        </div>
      </div>

      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/gif,image/webp"
        onChange={handleFileSelect}
        className="hidden"
        aria-label="Upload profile photo"
      />

      {/* Delete confirmation dialog */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 max-w-sm w-full mx-4 shadow-xl">
            <h4 className="text-lg font-semibold mb-2">Remove Profile Photo</h4>
            <p className="text-sm text-[#9CA3AF] mb-4">
              Are you sure you want to remove your profile photo? This will revert to the default avatar.
            </p>
            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setShowDeleteConfirm(false)}
                disabled={isDeleting}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleDelete}
                disabled={isDeleting}
                className="bg-[#EF4444] hover:bg-[#DC2626]"
              >
                {isDeleting ? "Removing..." : "Remove"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
