import { useQuery, useQueries, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import CBLogo from "@/components/cb-logo";
import { Trophy, User, Image as ImageIcon, Video, Save, Upload, LogOut, X, Trash2, Loader2, FolderOpen, Pencil, Check, Share2, Copy, ExternalLink, Palette, ImagePlus, Globe, AlertTriangle, ChevronRight, Star, LayoutDashboard, Megaphone, Ticket, Wallet, Lock, ShieldCheck, Eye, EyeOff, BarChart3, Crop, Menu, ChevronDown } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { SiYoutube, SiInstagram, SiTiktok, SiFacebook } from "react-icons/si";
import ColorWheelPicker from "@/components/color-wheel-picker";
import { slugify, slugifyWithId } from "@shared/slugify";
import { InviteDialog } from "@/components/invite-dialog";
import ContestantStagePanel from "@/components/contestant-stage-panel";
import OwnerAnalyticsPanel from "@/components/owner-analytics-panel";
import { Link } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { buildVimeoSrc, ensureVideoLoop } from "@/lib/media-utils";
import { getAuthToken } from "@/hooks/use-auth";
import { firebaseReauthenticate } from "@/lib/firebase";
import type { TalentProfile, Competition } from "@shared/schema";
import { useState, useRef, useCallback, useEffect } from "react";
import OCReferralBanner from "@/components/oc-referral-banner";
import { useAuth } from "@/hooks/use-auth";
import * as tus from "tus-js-client";
import NonprofitDeclarationForm, { emptyNonprofitDeclaration, type NonprofitDeclaration } from "@/components/nonprofit-declaration-form";
import ContestantTaxSettings from "@/components/contestant-tax-settings";
import {
  DEFAULT_NONPROFIT_CONTRIBUTION_PERCENT,
  declaredNonprofitName,
  effectiveNonprofitContributionRate,
  hasPrizeReadyNonprofitDeclaration,
  nonprofitAllocationCents,
} from "@shared/nonprofit-policy";
import DemoVimeoPreview from "@/components/demo-vimeo-preview";
import ImageCropDialog, { type ImageCropPosition } from "@/components/image-crop-dialog";
import { DEFAULT_TALENT_IMAGE_CROP_POSITION } from "@shared/image-crop";
import OCAccountPanel from "@/components/oc-account-panel";
import LoginEmailSettings from "@/components/login-email-settings";
import DeleteAccountSettings from "@/components/delete-account-settings";

interface Props {
  user: any;
  profile: TalentProfile | null;
  demoMode?: boolean;
}

export default function TalentDashboard({ user, profile, demoMode = false }: Props) {
  const { logout } = useAuth();
  const { toast } = useToast();
  const [displayName, setDisplayName] = useState(profile?.displayName || user.displayName || "");
  const [email, setEmail] = useState(profile?.email || user.email || "");
  const [showEmail, setShowEmail] = useState(profile?.showEmail ?? false);
  const [phone, setPhone] = useState(profile?.phone ?? "");
  const [smsOptIn, setSmsOptIn] = useState(profile?.smsOptIn ?? false);
  const [bio, setBio] = useState(profile?.bio || "");
  const [category, setCategory] = useState(profile?.category || "");
  const [location, setLocation] = useState(profile?.location || "");
  const [profileColor, setProfileColor] = useState(profile?.profileColor || "#FF5A09");
  const [profileBgImage, setProfileBgImage] = useState(profile?.profileBgImage || "");
  const parsedSocial = (() => {
    try {
      const raw = (profile as any)?.socialLinks;
      if (!raw) return {};
      return typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch { return {}; }
  })();
  const [socialYoutube, setSocialYoutube] = useState(parsedSocial.youtube || "");
  const [socialInstagram, setSocialInstagram] = useState(parsedSocial.instagram || "");
  const [socialTiktok, setSocialTiktok] = useState(parsedSocial.tiktok || "");
  const [socialFacebook, setSocialFacebook] = useState(parsedSocial.facebook || "");
  const [customLinks, setCustomLinks] = useState<{ label: string; url: string }[]>(
    Array.isArray(parsedSocial.customLinks) ? parsedSocial.customLinks : [],
  );
  const [nonprofitDeclaration, setNonprofitDeclaration] = useState<NonprofitDeclaration>({
    ...emptyNonprofitDeclaration,
    ...((profile as any)?.nonprofitDeclaration || {}),
    programAcknowledged: hasPrizeReadyNonprofitDeclaration((profile as any)?.nonprofitDeclaration),
    consentToDonate: hasPrizeReadyNonprofitDeclaration((profile as any)?.nonprofitDeclaration),
  });
  useEffect(() => {
    const saved = (profile as any)?.nonprofitDeclaration;
    if (!saved) return;
    const acknowledged = hasPrizeReadyNonprofitDeclaration(saved);
    setNonprofitDeclaration({
      ...emptyNonprofitDeclaration,
      ...saved,
      programAcknowledged: acknowledged,
      consentToDonate: saved.consentToDonate === true,
    });
  }, [profile?.id, (profile as any)?.nonprofitDeclaration]);
  const savedNonprofitDeclaration = (profile as any)?.nonprofitDeclaration || {};
  const hasSavedNonprofitDeclaration = hasPrizeReadyNonprofitDeclaration(savedNonprofitDeclaration);
  const savedNonprofitName = declaredNonprofitName(savedNonprofitDeclaration);
  const savedNonprofitRate = effectiveNonprofitContributionRate(savedNonprofitDeclaration.contributionRate);

  const savedPayoutInfo = (profile as any)?.payoutInfo || {};
  const hasSavedPayout = !!savedPayoutInfo.routingNumber;
  const [payoutLocked, setPayoutLocked] = useState<boolean>(hasSavedPayout);
  const [payoutReauthPassword, setPayoutReauthPassword] = useState("");
  const [payoutReauthError, setPayoutReauthError] = useState("");
  const [payoutReauthLoading, setPayoutReauthLoading] = useState(false);
  const [payoutRoutingNumber, setPayoutRoutingNumber] = useState<string>(savedPayoutInfo.routingNumber || "");
  const [payoutAccountNumber, setPayoutAccountNumber] = useState<string>(savedPayoutInfo.accountNumber || "");
  const [payoutAccountType, setPayoutAccountType] = useState<string>(savedPayoutInfo.accountType || "checking");
  const [payoutLegalName, setPayoutLegalName] = useState<string>(savedPayoutInfo.legalName || "");
  const [payoutSaving, setPayoutSaving] = useState(false);
  const [bgImageUploading, setBgImageUploading] = useState(false);
  const bgImageInputRef = useRef<HTMLInputElement>(null);
  const [selectedCompId, setSelectedCompId] = useState<string>("");
  const [imageUploading, setImageUploading] = useState(false);
  const [editingImageCrop, setEditingImageCrop] = useState<{ index: number; src: string; position: ImageCropPosition } | null>(null);
  const [savingImageCrop, setSavingImageCrop] = useState(false);
  const [videoUploading, setVideoUploading] = useState(false);
  const [videoUploadProgress, setVideoUploadProgress] = useState(0);
  const [videoUploadStep, setVideoUploadStep] = useState<"preparing" | "uploading" | "finalizing" | "done">("preparing");
  const [videoUploadSpeed, setVideoUploadSpeed] = useState("");
  const [videoUploadEta, setVideoUploadEta] = useState("");
  const [videoUploadFileName, setVideoUploadFileName] = useState("");
  const [videoUploadFileSize, setVideoUploadFileSize] = useState("");
  const [videoUploadComplete, setVideoUploadComplete] = useState(false);
  const [videoTitle, setVideoTitle] = useState("");
  const [videoTargetCompId, setVideoTargetCompId] = useState("");
  const [videoUploadDialogOpen, setVideoUploadDialogOpen] = useState(false);
  const [uploadStatus, setUploadStatus] = useState("");
  const [uploadError, setUploadError] = useState<{ type: "image" | "video"; message: string } | null>(null);
  const uploadStartTimeRef = useRef<number>(0);
  const lastBytesRef = useRef<number>(0);
  const lastTimeRef = useRef<number>(0);
  const [editingVideoUri, setEditingVideoUri] = useState<string | null>(null);
  const [editingVideoName, setEditingVideoName] = useState("");

  const [copiedShareId, setCopiedShareId] = useState<string | null>(null);
  const [editingPromoCode, setEditingPromoCode] = useState(false);
  const [customPromoCode, setCustomPromoCode] = useState("");
  const [promoCodeSaving, setPromoCodeSaving] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);

  const { data: competitions } = useQuery<Competition[]>({
    queryKey: ["/api/competitions"],
  });

  const { data: myContests } = useQuery<any[]>({
    queryKey: ["/api/contestants/me"],
    enabled: !!profile,
  });

  const activeCompetitions = competitions?.filter(
    (c) => c.status === "active" || c.status === "voting"
  ) || [];
  const appliedIds = new Set(myContests?.map((c: any) => c.competitionId) || []);
  const appliedContests = myContests?.filter((c: any) => c.applicationStatus === "approved" || c.applicationStatus === "pending") || [];
  const approvedContests = myContests?.filter((c: any) => c.applicationStatus === "approved") || [];
  const hasActiveEntry = appliedContests.length > 0;
  const hasChronicBrandsPromotion = appliedContests.some((c: any) => c.chronicBrandsPromotionEnabled !== false);

  const competitionVideoQueries = useQueries({
    queries: approvedContests.map((contest: any) => ({
      queryKey: ["/api/vimeo/videos", String(contest.competitionId)],
      queryFn: async () => {
        const token = getAuthToken();
        const res = await fetch(`/api/vimeo/videos?competitionId=${contest.competitionId}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok) throw new Error("Failed to load videos for this competition");
        return res.json();
      },
      enabled: !!profile,
    })),
  });

  const selectedVideoQueryIndex = approvedContests.findIndex(
    (contest: any) => String(contest.competitionId) === selectedCompId,
  );
  const selectedVideoQuery = selectedVideoQueryIndex >= 0 ? competitionVideoQueries[selectedVideoQueryIndex] : undefined;
  const vimeoVideos = selectedVideoQuery?.data as any[] | undefined;
  const videosLoading = Boolean(selectedVideoQuery?.isLoading);
  const videoTargetIndex = approvedContests.findIndex(
    (contest: any) => String(contest.competitionId) === videoTargetCompId,
  );
  const videoTargetQuery = videoTargetIndex >= 0 ? competitionVideoQueries[videoTargetIndex] : undefined;
  const videoTargetVideos = (videoTargetQuery?.data as any[] | undefined) || [];
  const videoTargetHasVideo = videoTargetVideos.length > 0;

  const { data: financialOverview } = useQuery<any>({
    queryKey: ["/api/payroll/my-overview"],
    enabled: !!profile,
  });
  const eligibleEarningsCents = Number(financialOverview?.earnings?.grossCents || 0);
  const recordedNonprofitCents = Number(financialOverview?.earnings?.nonprofitCents
    ?? financialOverview?.competitions?.reduce((sum: number, competition: any) =>
      sum + Number(competition.contestants?.[0]?.nonprofitCents || 0), 0)
    ?? 0);
  const currentNonprofitRate = financialOverview?.earnings?.charityPercentage
    ?? savedNonprofitRate
    ?? DEFAULT_NONPROFIT_CONTRIBUTION_PERCENT;
  const estimatedNonprofitCents = Number(financialOverview?.earnings?.estimatedNonprofitCents
    ?? (eligibleEarningsCents > 0
      ? nonprofitAllocationCents(eligibleEarningsCents, currentNonprofitRate)
      : 0));

  const { data: myRefCode } = useQuery<{ code: string } | null>({
    queryKey: ["/api/referral/my-code"],
    enabled: !!profile,
  });

  const { data: driveImages, isLoading: imagesLoading } = useQuery<any[]>({
    queryKey: ["/api/drive/images"],
    queryFn: async () => {
      const token = getAuthToken();
      const res = await fetch(`/api/drive/images`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error("Failed to load images");
      return res.json();
    },
    enabled: !!profile,
  });

  const handlePayoutReauth = async () => {
    setPayoutReauthLoading(true);
    setPayoutReauthError("");
    try {
      await firebaseReauthenticate(payoutReauthPassword);
      setPayoutLocked(false);
      setPayoutReauthPassword("");
    } catch {
      setPayoutReauthError("Incorrect password. Please try again.");
    } finally {
      setPayoutReauthLoading(false);
    }
  };

  const handleSavePayoutInfo = async () => {
    setPayoutSaving(true);
    try {
      await apiRequest("PATCH", "/api/talent-profiles/me", {
        payoutInfo: {
          method: "ach",
          routingNumber: payoutRoutingNumber.trim(),
          accountNumber: payoutAccountNumber.trim(),
          accountType: payoutAccountType,
          legalName: payoutLegalName.trim(),
        },
      });
      queryClient.invalidateQueries({ queryKey: ["/api/talent-profiles/me"] });
      setPayoutLocked(true);
      toast({ title: "Bank info saved!", description: "We'll use this when sending your earnings." });
    } catch (err: any) {
      toast({ title: "Save failed", description: err.message || "Could not save payout info.", variant: "destructive" });
    } finally {
      setPayoutSaving(false);
    }
  };

  const saveProfileMutation = useMutation({
    mutationFn: async () => {
      const socialLinks: Record<string, any> = {};
      if (socialYoutube.trim()) socialLinks.youtube = socialYoutube.trim();
      if (socialInstagram.trim()) socialLinks.instagram = socialInstagram.trim();
      if (socialTiktok.trim()) socialLinks.tiktok = socialTiktok.trim();
      if (socialFacebook.trim()) socialLinks.facebook = socialFacebook.trim();
      const validCustomLinks = customLinks.filter((l) => l.label.trim() && l.url.trim() && /^https?:\/\//i.test(l.url.trim()));
      if (validCustomLinks.length > 0) socialLinks.customLinks = validCustomLinks;
      const data = { displayName, email, showEmail, phone: phone.trim() || null, smsOptIn: phone.trim() ? smsOptIn : false, bio, category, location, profileColor, profileBgImage: profileBgImage || null, socialLinks: Object.keys(socialLinks).length > 0 ? JSON.stringify(socialLinks) : null, nonprofitDeclaration };
      if (profile) {
        await apiRequest("PATCH", "/api/talent-profiles/me", data);
      } else {
        await apiRequest("POST", "/api/talent-profiles", data);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/talent-profiles/me"] });
      toast({ title: "Profile saved!", description: "Your talent profile has been updated." });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message.replace(/^\d+:\s*/, ""), variant: "destructive" });
    },
  });

  const handleBgImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/\.(jpe?g)$/i.test(file.name)) {
      toast({ title: "Invalid file type", description: "Only JPEG images (.jpg, .jpeg) are allowed.", variant: "destructive" });
      if (bgImageInputRef.current) bgImageInputRef.current.value = "";
      return;
    }
    setBgImageUploading(true);
    try {
      const token = getAuthToken();
      const formData = new FormData();
      formData.append("image", file);
      const res = await fetch("/api/talent-profiles/me/bg-image", {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || "Upload failed");
      }
      const { url } = await res.json();
      setProfileBgImage(url);
      queryClient.invalidateQueries({ queryKey: ["/api/talent-profiles/me"] });
      toast({ title: "Background uploaded!", description: "Your profile background image has been saved." });
    } catch (err: any) {
      toast({ title: "Upload failed", description: err.message || "Could not upload background image.", variant: "destructive" });
    } finally {
      setBgImageUploading(false);
      if (bgImageInputRef.current) bgImageInputRef.current.value = "";
    }
  };

  const [leaveTarget, setLeaveTarget] = useState<{ contestantId: number; title: string } | null>(null);
  const [leaveConfirmText, setLeaveConfirmText] = useState("");
  const [selectedDivisionByCompetition, setSelectedDivisionByCompetition] = useState<Record<number, string>>({});

  const applyMutation = useMutation({
    mutationFn: async (input: { competitionId: number; contestantDivision?: string }) => {
      await apiRequest("POST", `/api/competitions/${input.competitionId}/apply`, {
        contestantDivision: input.contestantDivision,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/contestants/me"] });
      toast({ title: "Applied!", description: "Your application has been submitted for review." });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message.replace(/^\d+:\s*/, ""), variant: "destructive" });
    },
  });

  const leaveMutation = useMutation({
    mutationFn: async (contestantId: number) => {
      await apiRequest("DELETE", `/api/contestants/me/${contestantId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/contestants/me"] });
      setLeaveTarget(null);
      setLeaveConfirmText("");
      toast({ title: "Left competition", description: "You have been removed from the competition." });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message.replace(/^\d+:\s*/, ""), variant: "destructive" });
    },
  });

  const deleteImageMutation = useMutation({
    mutationFn: async (fileId: string) => {
      await apiRequest("DELETE", `/api/drive/images/${fileId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/drive/images"] });
      queryClient.invalidateQueries({ queryKey: ["/api/talent-profiles/me"] });
      toast({ title: "Image removed", description: "The image has been removed from your profile." });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message.replace(/^\d+:\s*/, ""), variant: "destructive" });
    },
  });

  const saveImageCrop = async () => {
    if (!editingImageCrop || !profile || demoMode) return;
    setSavingImageCrop(true);
    try {
      const positions = Array.from({ length: profile.imageUrls?.length || 0 }, (_, index) =>
        profile.imageCropPositions?.[index] || { ...DEFAULT_TALENT_IMAGE_CROP_POSITION },
      );
      positions[editingImageCrop.index] = editingImageCrop.position;
      await apiRequest("PATCH", "/api/talent-profiles/me", { imageCropPositions: positions });
      queryClient.invalidateQueries({ queryKey: ["/api/talent-profiles/me"] });
      queryClient.invalidateQueries({ queryKey: ["/api/drive/images"] });
      setEditingImageCrop(null);
      toast({ title: "Image framing saved", description: "Your updated crop is now used on your public profile and competition card." });
    } catch (err: any) {
      toast({ title: "Save failed", description: err.message || "Could not save image framing.", variant: "destructive" });
    } finally {
      setSavingImageCrop(false);
    }
  };

  const deleteVideoMutation = useMutation({
    mutationFn: async ({ videoUri, competitionId }: { videoUri: string; competitionId: number }) => {
      const videoId = videoUri.split("/").pop();
      await apiRequest("DELETE", `/api/vimeo/videos/${videoId}?competitionId=${competitionId}`);
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ["/api/vimeo/videos", String(variables.competitionId)] });
      toast({ title: "Video removed", description: "The video has been removed from this competition." });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message.replace(/^\d+:\s*/, ""), variant: "destructive" });
    },
  });

  const renameVideoMutation = useMutation({
    mutationFn: async ({ videoUri, name, competitionId }: { videoUri: string; name: string; competitionId: number }) => {
      const videoId = videoUri.split("/").pop();
      await apiRequest("PATCH", `/api/vimeo/videos/${videoId}`, { name, competitionId });
    },
    onSuccess: (_data, variables) => {
      setEditingVideoUri(null);
      setEditingVideoName("");
      queryClient.invalidateQueries({ queryKey: ["/api/vimeo/videos", String(variables.competitionId)] });
      toast({ title: "Renamed", description: "Video name updated." });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message.replace(/^\d+:\s*/, ""), variant: "destructive" });
    },
  });

  const handleImageUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedCompId) return;

    setImageUploading(true);
    setUploadError(null);
    setUploadStatus("Uploading photo to Google Drive...");
    try {
      const formData = new FormData();
      formData.append("image", file);
      formData.append("competitionId", selectedCompId);

      const token = getAuthToken();
      const res = await fetch("/api/drive/upload", {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Upload failed");
      }

      setUploadStatus("");
      queryClient.invalidateQueries({ queryKey: ["/api/drive/images"] });
      queryClient.invalidateQueries({ queryKey: ["/api/talent-profiles/me"] });
      toast({ title: "Uploaded!", description: "Your photo has been uploaded successfully." });
    } catch (err: any) {
      setUploadStatus("");
      setUploadError({ type: "image", message: err.message || "Photo upload failed" });
      toast({ title: "Upload failed", description: err.message, variant: "destructive" });
    } finally {
      setImageUploading(false);
      if (imageInputRef.current) imageInputRef.current.value = "";
    }
  }, [selectedCompId, toast]);

  const handleVideoUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !videoTargetCompId) return;

    const fileSizeMb = (file.size / (1024 * 1024)).toFixed(1);
    setVideoUploadDialogOpen(false);
    setVideoUploading(true);
    setVideoUploadProgress(0);
    setVideoUploadStep("preparing");
    setVideoUploadSpeed("");
    setVideoUploadEta("");
    setVideoUploadFileName(file.name);
    setVideoUploadFileSize(`${fileSizeMb} MB`);
    setVideoUploadComplete(false);
    setUploadError(null);
    setUploadStatus("Requesting upload slot...");
    uploadStartTimeRef.current = Date.now();
    lastBytesRef.current = 0;
    lastTimeRef.current = Date.now();

    try {
      const token = getAuthToken();
      const ticketRes = await fetch("/api/vimeo/upload-ticket", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          fileSize: file.size,
          competitionId: videoTargetCompId,
          videoTitle: videoTitle.trim(),
          replace: videoTargetHasVideo,
        }),
      });

      if (!ticketRes.ok) {
        const err = await ticketRes.json();
        throw new Error(err.message || "Failed to create upload ticket");
      }

      const ticket = await ticketRes.json();
      setVideoUploadStep("uploading");
      setUploadStatus("Starting upload...");

      const doTusUpload = (uploadLink: string, onProgress: (pct: number, mbUp: string, mbTotal: string, speed: string, eta: string) => void): Promise<void> => {
        lastBytesRef.current = 0;
        lastTimeRef.current = Date.now();
        return new Promise<void>((resolve, reject) => {
          const upload = new tus.Upload(file, {
            uploadUrl: uploadLink,
            onError: (error) => {
              reject(new Error(error.message || "Video upload failed"));
            },
            onProgress: (bytesUploaded, bytesTotal) => {
              const pct = Math.round((bytesUploaded / bytesTotal) * 100);
              const mbUploaded = (bytesUploaded / (1024 * 1024)).toFixed(1);
              const mbTotalStr = (bytesTotal / (1024 * 1024)).toFixed(1);

              const now = Date.now();
              const elapsed = (now - lastTimeRef.current) / 1000;
              let speedStr = "";
              let etaStr = "";
              if (elapsed >= 1) {
                const bytesDelta = bytesUploaded - lastBytesRef.current;
                const speed = bytesDelta / elapsed;
                lastBytesRef.current = bytesUploaded;
                lastTimeRef.current = now;
                if (speed > 0) {
                  speedStr = `${(speed / (1024 * 1024)).toFixed(1)} MB/s`;
                  const remaining = bytesTotal - bytesUploaded;
                  const etaSec = Math.round(remaining / speed);
                  etaStr = etaSec < 60 ? `~${etaSec}s remaining` : `~${Math.floor(etaSec / 60)}m ${etaSec % 60}s remaining`;
                }
              }
              onProgress(pct, mbUploaded, mbTotalStr, speedStr, etaStr);
            },
            onSuccess: () => resolve(),
          });
          upload.start();
        });
      };

      await doTusUpload(ticket.uploadLink, (pct, mbUp, mbTotal, speed, eta) => {
        setVideoUploadProgress(pct);
        setUploadStatus(`${mbUp} MB / ${mbTotal} MB`);
        if (speed) setVideoUploadSpeed(speed);
        if (eta) setVideoUploadEta(eta);
      });

      setVideoUploadStep("finalizing");
      setVideoUploadProgress(100);
      setUploadStatus("Processing your video...");
      setVideoUploadSpeed("");
      setVideoUploadEta("");

      const finalizeToken = getAuthToken();
      const finalizeRes = await fetch("/api/vimeo/finalize-upload", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          ...(finalizeToken ? { Authorization: `Bearer ${finalizeToken}` } : {}),
          },
          body: JSON.stringify({
            videoUri: ticket.videoUri,
            competitionId: videoTargetCompId,
            completeUri: ticket.completeUri || null,
          }),
      });
      if (!finalizeRes.ok) {
        const result = await finalizeRes.json().catch(() => ({}));
        throw new Error(result.message || "The video uploaded but could not be attached to this competition.");
      }

      setVideoUploadStep("done");
      setVideoUploadComplete(true);
      setUploadStatus("Upload complete!");
      setVideoTitle("");
      toast({ title: "Video uploaded!", description: "Your video has been saved. It may take a moment for the thumbnail to appear." });

      queryClient.invalidateQueries({ queryKey: ["/api/vimeo/videos", videoTargetCompId] });

      let pollCount = 0;
      const pollInterval = setInterval(() => {
        pollCount++;
        queryClient.invalidateQueries({ queryKey: ["/api/vimeo/videos", videoTargetCompId] });
        if (pollCount >= 6) clearInterval(pollInterval);
      }, 5000);

      setTimeout(() => {
        setVideoUploading(false);
        setVideoUploadProgress(0);
        setVideoUploadComplete(false);
      }, 4000);
    } catch (err: any) {
      setUploadStatus("");
      setUploadError({ type: "video", message: err.message || "Video upload failed" });
      toast({ title: "Upload failed", description: err.message, variant: "destructive" });
      setVideoUploading(false);
      setVideoUploadProgress(0);
    } finally {
      if (videoInputRef.current) videoInputRef.current.value = "";
    }
  }, [toast, videoTargetCompId, videoTargetHasVideo, videoTitle]);

  useEffect(() => {
    if (!selectedCompId && appliedContests.length > 0) {
      setSelectedCompId(String(appliedContests[0].competitionId));
    }
  }, [appliedContests, selectedCompId]);

  useEffect(() => {
    const approvedIds = new Set(approvedContests.map((contest: any) => String(contest.competitionId)));
    if (approvedContests.length > 0 && !approvedIds.has(videoTargetCompId)) {
      setVideoTargetCompId(String(approvedContests[0].competitionId));
    }
  }, [approvedContests, videoTargetCompId]);

  const openVideoUploadDialog = (competitionId?: number) => {
    const targetId = competitionId ? String(competitionId) : videoTargetCompId;
    if (targetId) {
      setVideoTargetCompId(targetId);
      setSelectedCompId(targetId);
    }
    setVideoTitle("");
    setUploadError(null);
    setVideoUploadDialogOpen(true);
  };

  const handleSavePromoCode = async () => {
    if (!customPromoCode.trim()) return;
    setPromoCodeSaving(true);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error("Not authenticated");
      const res = await fetch("/api/referral/my-code", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ newCode: customPromoCode.trim() }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.message || "Failed to update code");
      }
      queryClient.invalidateQueries({ queryKey: ["/api/referral/my-code"] });
      setEditingPromoCode(false);
      toast({ title: "Promo code updated!", description: `Your new code is ${customPromoCode.trim().toUpperCase()}` });
    } catch (err: any) {
      toast({ title: "Error", description: err.message || "Failed to update promo code", variant: "destructive" });
    } finally {
      setPromoCodeSaving(false);
    }
  };

  const ensureRefCode = async (): Promise<string | null> => {
    if (myRefCode?.code) return myRefCode.code;
    try {
      const token = await getAuthToken();
      if (!token) return null;
      const res = await fetch("/api/referral/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        queryClient.invalidateQueries({ queryKey: ["/api/referral/my-code"] });
        return data.code || null;
      }
    } catch {}
    return null;
  };

  const buildShareUrl = (contest: any) => {
    const comp = competitions?.find(c => c.id === contest.competitionId);
    const catSlug = slugify(contest.competitionCategory || comp?.category || "competition");
    const compSlug = slugify(contest.competitionTitle || "contest");
    const talentSlug = slugify(displayName || profile?.displayName || "talent");
    const refCode = myRefCode?.code || talentSlug;
    return `${window.location.origin}/thequest/${catSlug}/${compSlug}/${talentSlug}?ref=${encodeURIComponent(refCode)}`;
  };

  const buildRecruitUrl = (contest: any) => {
    const refCode = myRefCode?.code || slugify(displayName || profile?.displayName || "talent");
    return `${window.location.origin}/thequest/nominate?competition=${contest.competitionId}&ref=${encodeURIComponent(refCode)}`;
  };

  const buildChronicBrandsPromotionUrl = (contest: any) => {
    const code = myRefCode?.code;
    if (!code) return null;
    const base = contest.chronicBrandsPromotionUrl || "https://chronicbrandsusa.com/";
    try {
      const url = new URL(base);
      url.searchParams.set("promoCode", code);
      url.searchParams.set("competitionId", String(contest.competitionId));
      url.searchParams.set("source", "thequest");
      return url.toString();
    } catch {
      return `${base}?promoCode=${encodeURIComponent(code)}&competitionId=${contest.competitionId}&source=thequest`;
    }
  };

  const handleCopyRecruitLink = async (contest: any) => {
    const url = buildRecruitUrl(contest);
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = url;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
    setCopiedShareId(`recruit-${contest.id}`);
    toast({ title: "Recruit link copied!", description: "Share this link to invite someone to compete. Your promo code will be auto-applied." });
    setTimeout(() => setCopiedShareId(null), 3000);
  };

  const handleCopyShareLink = async (contest: any) => {
    const url = buildShareUrl(contest);
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = url;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
    setCopiedShareId(contest.id.toString());
    toast({ title: "Link copied!", description: "Your personal voting link has been copied. Share it anywhere!" });
    setTimeout(() => setCopiedShareId(null), 3000);
  };

  const handleNativeShare = async (contest: any) => {
    const url = buildShareUrl(contest);
    const name = displayName || profile?.displayName || "me";
    if (navigator.share) {
      try {
        await navigator.share({ title: `Vote for ${name} on The Quest!`, url });
        return;
      } catch { /* fall through to copy */ }
    }
    await handleCopyShareLink(contest);
  };

  const [activeSection, setActiveSection] = useState<"profile" | "media" | "competitions" | "analytics" | "earnings" | "tax">(() =>
    new URLSearchParams(window.location.search).get("section") === "tax" ? "tax" : "profile",
  );

  const totalVotes = myContests?.reduce((acc: number, c: any) => acc + (c.voteCount || 0), 0) || 0;
  const approvedCount = approvedContests.length;
  const pendingCount = myContests?.filter((c: any) => c.applicationStatus === "pending").length || 0;

  const navItems = [
    { id: "profile" as const, label: "My Profile", sublabel: "Info, bio & customization", icon: User },
    { id: "media" as const, label: "Media Library", sublabel: "Photos & videos", icon: FolderOpen },
    { id: "competitions" as const, label: "Competitions", sublabel: "Applications & sharing", icon: Trophy },
    { id: "analytics" as const, label: "Analytics", sublabel: "Visitors & plays", icon: BarChart3 },
    { id: "earnings" as const, label: "Earnings", sublabel: "Payouts & nonprofit", icon: Wallet },
    { id: "tax" as const, label: "Tax details", sublabel: "Forms & secure information", icon: ShieldCheck },
  ];

  const activeNav = navItems.find((n) => n.id === activeSection);

  return (
    <div className="quest-dashboard min-h-screen bg-[#090909] text-white">
      {/* Top Nav */}
      <nav className="sticky top-0 z-50 bg-[#090909]/90 backdrop-blur-xl border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center justify-between h-14">
          <Link href="/" className="flex items-center gap-2.5" data-testid="link-home">
            <CBLogo size="sm" showText={false} />
            <span className="font-serif text-lg font-bold tracking-tight">The Quest</span>
          </Link>
          <div className="flex items-center gap-2">
            <div className="hidden sm:flex items-center gap-2 bg-white/[0.06] border border-white/10 rounded-full pl-1 pr-3 py-1.5">
              <Avatar className="h-6 w-6">
                <AvatarImage src={user.profileImageUrl || ""} />
                <AvatarFallback className="bg-orange-500/20 text-orange-400 text-[10px] font-bold">
                  {(user.displayName || user.email || "U").charAt(0).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <span className="text-xs text-white/60">{user.displayName || user.email}</span>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="h-9 shrink-0 gap-2 rounded-md border-orange-400/50 bg-orange-500/10 px-3 text-xs font-semibold text-orange-100 hover:bg-orange-500/20 hover:text-white"
              onClick={() => logout()}
              data-testid="button-logout"
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </Button>
          </div>
        </div>
      </nav>

      {/* Mobile sticky context bar — identity + tab switcher, always visible while scrolling */}
      <div className="lg:hidden sticky top-14 z-40 bg-[#090909]/95 backdrop-blur-xl border-b border-white/10">
        {/* Identity strip */}
        <div className="flex items-center gap-2.5 px-4 pt-2.5 pb-2">
          <Avatar className="h-7 w-7 rounded-lg border border-orange-500/30 flex-shrink-0">
            <AvatarImage src={user.profileImageUrl || profile?.profileBgImage || ""} className="object-cover" />
            <AvatarFallback className="rounded-lg bg-orange-500/15 text-orange-300 text-xs font-bold">
              {(displayName || user.displayName || "C").charAt(0).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-white leading-none truncate">{displayName || user.displayName}</p>
            <p className="text-[10px] text-white/35 mt-0.5">
              Contestant
            </p>
          </div>
          <InviteDialog senderLevel={2} />
        </div>
        <div className="px-4 pb-3">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="flex w-full min-h-14 items-center gap-3 rounded-xl border border-orange-500/40 bg-orange-500/10 px-3 py-2 text-left active:bg-orange-500/20"
                aria-label={`Current section: ${activeNav?.label}. Open dashboard menu`}
                data-testid="button-mobile-menu"
              >
                {activeNav && <activeNav.icon className="h-5 w-5 flex-shrink-0 text-orange-400" />}
                <span className="min-w-0 flex-1">
                  <span className="block text-[10px] uppercase tracking-wider text-white/40">You are in</span>
                  <span className="block truncate text-base font-bold text-white">{activeNav?.label}</span>
                </span>
                <span className="flex items-center gap-1.5 text-xs font-semibold text-orange-300">
                  Menu <Menu className="h-5 w-5" />
                </span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-[calc(100vw-2rem)] max-w-sm border-white/10 bg-[#141414] text-white">
              {navItems.map(({ id, label, sublabel, icon: Icon }) => (
                <DropdownMenuItem
                  key={id}
                  onSelect={() => setActiveSection(id)}
                  data-demo-navigation="allowed"
                  data-testid={`sticky-tab-${id}`}
                  className={`min-h-12 gap-3 ${activeSection === id ? "bg-orange-500/15 text-orange-300" : "text-white/75"}`}
                >
                  <Icon className="h-4 w-4 flex-shrink-0" />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">{label}</span>
                    <span className="block text-[11px] text-white/40">{sublabel}</span>
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 lg:py-8">
        {/* Header — desktop only; mobile identity + tabs live in the sticky bar */}
        <div className="hidden lg:block rounded-2xl border border-white/10 bg-gradient-to-br from-white/[0.08] to-white/[0.02] p-5 sm:p-6 mb-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Avatar className="h-12 w-12 rounded-xl border border-orange-500/30 flex-shrink-0">
                <AvatarImage src={user.profileImageUrl || profile?.profileBgImage || ""} className="object-cover" />
                <AvatarFallback className="rounded-xl bg-orange-500/15 text-orange-300 text-lg font-bold">
                  {(displayName || user.displayName || "C").charAt(0).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div>
                <p className="text-[11px] uppercase tracking-[0.18em] text-orange-300/80 mb-1">Creator workspace</p>
                <h1 className="text-xl sm:text-2xl font-bold leading-none" data-testid="text-dashboard-title">{displayName || user.displayName || "Talent Dashboard"}</h1>
                <p className="text-white/35 text-xs mt-0.5">Welcome back — manage your profile, media, and earnings here</p>
              </div>
            </div>
            <InviteDialog senderLevel={2} />
          </div>
        </div>

        {/* Setup checklist — action items the user still needs to complete */}
        {(() => {
          const hasPhoto = !!(user.profileImageUrl || (profile?.imageUrls && profile.imageUrls.length > 0));
          const savedDeclaration = (profile as any)?.nonprofitDeclaration || {};
          const hasNonprofitDecision = hasPrizeReadyNonprofitDeclaration(savedDeclaration);
          const hasEmail = !!(profile?.email || user.email);
          const items = [
            !hasPhoto && {
              icon: "📸",
              title: "Add a profile photo",
              desc: "Fans and voters will see your picture — it makes a big difference.",
              action: () => setActiveSection("media"),
              cta: "Go to Media",
            },
            !hasEmail && {
              icon: "📧",
              title: "Add your email",
              desc: "We need your email to reach you when it's time to arrange your payout.",
              action: () => setActiveSection("profile"),
              cta: "Update Profile",
            },
            !hasNonprofitDecision && {
              icon: "!",
              title: "Required nonprofit declaration",
              desc: "Name a nonprofit and acknowledge the required contribution policy before prize earnings can be paid.",
              action: () => setActiveSection("earnings"),
              cta: "Complete declaration",
            },
          ].filter(Boolean) as { icon: string; title: string; desc: string; action: () => void; cta: string }[];

          if (items.length === 0) return null;
          return (
            <Collapsible className="mb-6 rounded-2xl border border-amber-500/25 bg-amber-500/[0.06]">
              <CollapsibleTrigger className="group flex w-full min-h-12 items-center gap-2 p-4 text-left" data-testid="toggle-setup-items">
                <AlertTriangle className="h-4 w-4 flex-shrink-0 text-amber-400" />
                <span className="text-amber-400 font-semibold text-sm">A few things left to set up</span>
                <span className="text-[11px] text-white/35">{items.length} item{items.length !== 1 ? "s" : ""} remaining</span>
                <ChevronDown className="ml-auto h-4 w-4 flex-shrink-0 text-amber-400 transition-transform group-data-[state=open]:rotate-180" />
              </CollapsibleTrigger>
              <CollapsibleContent className="px-4 pb-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                {items.map((item) => (
                  <button
                    key={item.title}
                    onClick={item.action}
                    className="flex-1 min-w-[200px] text-left rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.07] hover:border-orange-500/25 transition-all p-3 group"
                  >
                    <div className="flex items-start gap-2">
                      <span className="text-base leading-none mt-0.5">{item.icon}</span>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-white group-hover:text-orange-300 transition-colors">{item.title}</p>
                        <p className="mt-0.5 text-[11px] text-white/40 leading-snug">{item.desc}</p>
                      </div>
                    </div>
                    <div className="mt-2 text-[11px] font-semibold text-orange-400 group-hover:text-orange-300">
                      {item.cta} →
                    </div>
                  </button>
                ))}
              </div>
              </CollapsibleContent>
            </Collapsible>
          );
        })()}

        {/* Stats strip */}
        <div className="grid grid-cols-3 gap-3 sm:gap-4 mb-6">
          {[
            { label: "Competitions", value: approvedCount, icon: Trophy, color: "text-orange-400" },
            { label: "Tournament points", value: totalVotes.toLocaleString(), icon: Star, color: "text-amber-400" },
            { label: "Pending", value: pendingCount, icon: AlertTriangle, color: "text-yellow-500" },
          ].map(({ label, value, icon: Icon, color }) => (
            <div key={label} className="bg-white/[0.04] border border-white/10 rounded-xl p-3 sm:p-4 flex items-center gap-3 hover:border-orange-500/25 transition-colors">
              <div className={`hidden sm:flex h-9 w-9 rounded-lg bg-white/[0.06] items-center justify-center flex-shrink-0 ${color}`}>
                <Icon className="h-4 w-4" />
              </div>
              <div>
                <p className="text-lg sm:text-2xl font-bold leading-none tabular-nums">{value}</p>
                <p className="text-[11px] text-white/35 mt-0.5">{label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Layout: sidebar + content */}
        <div className="flex flex-col lg:flex-row gap-6">
          {/* Sidebar nav - desktop */}
          <aside className="hidden lg:flex flex-col w-60 flex-shrink-0 gap-1 rounded-2xl border border-white/10 bg-white/[0.025] p-2">
            {navItems.map(({ id, label, sublabel, icon: Icon }) => (
              <button
                key={id}
                onClick={() => setActiveSection(id)}
                data-demo-navigation="allowed"
                data-testid={`nav-${id}`}
                className={`w-full text-left rounded-xl px-3.5 py-3 flex items-center gap-3 transition-all duration-200 group ${
                  activeSection === id
                    ? "bg-gradient-to-r from-orange-500/20 to-amber-500/10 border border-orange-500/30 text-white"
                    : "text-white/40 hover:text-white/70 hover:bg-white/[0.04] border border-transparent"
                }`}
              >
                <div className={`h-8 w-8 rounded-lg flex items-center justify-center flex-shrink-0 transition-colors ${
                  activeSection === id ? "bg-orange-500/20 text-orange-400" : "bg-white/[0.06] text-white/30 group-hover:text-white/50"
                }`}>
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className={`text-sm font-semibold leading-none ${activeSection === id ? "text-white" : ""}`}>{label}</p>
                  <p className="text-[10px] text-white/30 mt-0.5 leading-none truncate">{sublabel}</p>
                </div>
                {activeSection === id && <ChevronRight className="h-3.5 w-3.5 text-orange-400 ml-auto flex-shrink-0" />}
              </button>
            ))}
          </aside>

          {/* Main content */}
          <div className="flex-1 min-w-0">
            <Tabs value={activeSection} onValueChange={(v) => setActiveSection(v as any)}>

          <TabsContent value="profile">
            <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 sm:p-6 space-y-5 pb-28 lg:pb-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="displayName" className="text-white/60">Display Name</Label>
                  <Input id="displayName" value={displayName} onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Your stage name" data-testid="input-display-name"
                    className="bg-white/[0.07] border-white/15 text-white placeholder:text-white/25" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="email" className="text-white/60">Contact email</Label>
                  <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                    placeholder="your@email.com" data-testid="input-email"
                    className="bg-white/[0.07] border-white/15 text-white placeholder:text-white/25" />
                  <p className="text-xs text-white/40">Used for profile contact; changing it does not change your sign-in email.</p>
                </div>
              </div>
              <LoginEmailSettings currentEmail={user.email || ""} />
              <DeleteAccountSettings />
              <div className="space-y-3 rounded-md bg-white/[0.06] border border-white/12 px-4 py-3">
                <div className="space-y-1.5">
                  <Label htmlFor="phone" className="text-white/60">Phone (optional)</Label>
                  <Input id="phone" type="tel" inputMode="tel" autoComplete="tel" value={phone}
                    onChange={(e) => { setPhone(e.target.value); if (!e.target.value.trim()) setSmsOptIn(false); }}
                    placeholder="(555) 123-4567" data-testid="input-phone"
                    className="bg-white/[0.07] border-white/15 text-white placeholder:text-white/25" />
                  <p className="text-xs text-white/40">Never shown publicly. Only hosts of events you enter can see it.</p>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <Label htmlFor="smsOptIn" className="text-white/80 text-sm font-medium cursor-pointer">Allow event hosts to text me</Label>
                    <p className="text-xs text-white/40 mt-0.5">Optional. Message and data rates may apply. You can turn this off at any time.</p>
                  </div>
                  <Switch id="smsOptIn" checked={smsOptIn && !!phone.trim()} disabled={!phone.trim()} onCheckedChange={setSmsOptIn}
                    data-testid="switch-sms-opt-in" className="data-[state=checked]:bg-orange-500" />
                </div>
              </div>
              <div className="flex items-center justify-between rounded-md bg-white/[0.06] border border-white/12 px-4 py-3">
                <div>
                  <Label htmlFor="showEmail" className="text-white/80 text-sm font-medium cursor-pointer">Show email on my profile</Label>
                  <p className="text-xs text-white/40 mt-0.5">Voters will see your email for booking inquiries</p>
                </div>
                <Switch
                  id="showEmail"
                  checked={showEmail}
                  onCheckedChange={setShowEmail}
                  data-testid="switch-show-email"
                  className="data-[state=checked]:bg-orange-500"
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="category" className="text-white/60">Category</Label>
                  <Input id="category" value={category} onChange={(e) => setCategory(e.target.value)}
                    placeholder="e.g., Music, Modeling, Bodybuilding" data-testid="input-category"
                    className="bg-white/[0.07] border-white/15 text-white placeholder:text-white/20" />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="location" className="text-white/60">Location</Label>
                <Input id="location" value={location} onChange={(e) => setLocation(e.target.value)}
                  placeholder="City, State" data-testid="input-location"
                  className="bg-white/[0.07] border-white/15 text-white placeholder:text-white/20" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="bio" className="text-white/60">Bio</Label>
                <Textarea id="bio" value={bio} onChange={(e) => setBio(e.target.value)}
                  placeholder="Tell us about yourself and your talent..."
                  className="min-h-[120px] resize-y bg-white/[0.07] border-white/15 text-white placeholder:text-white/20" data-testid="input-bio" />
              </div>

              <div className="space-y-4 rounded-md bg-white/[0.03] border border-white/10 p-5">
                <div className="flex items-center gap-2 border-b border-white/10 pb-3">
                  <Globe className="h-5 w-5 text-orange-400" />
                  <div>
                    <Label className="text-white text-sm font-semibold">Social Media Links</Label>
                    <p className="text-xs text-white/40 mt-0.5">Add your social media profiles. These will appear on your public profile page.</p>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label className="text-white/60 flex items-center gap-1.5"><SiYoutube className="h-3.5 w-3.5 text-red-500" /> YouTube</Label>
                    <Input value={socialYoutube} onChange={(e) => setSocialYoutube(e.target.value)}
                      placeholder="https://youtube.com/@yourchannel" data-testid="input-social-youtube"
                      className="bg-white/[0.07] border-white/15 text-white placeholder:text-white/20" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-white/60 flex items-center gap-1.5"><SiInstagram className="h-3.5 w-3.5 text-pink-500" /> Instagram</Label>
                    <Input value={socialInstagram} onChange={(e) => setSocialInstagram(e.target.value)}
                      placeholder="https://instagram.com/yourhandle" data-testid="input-social-instagram"
                      className="bg-white/[0.07] border-white/15 text-white placeholder:text-white/20" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-white/60 flex items-center gap-1.5"><SiTiktok className="h-3.5 w-3.5 text-white" /> TikTok</Label>
                    <Input value={socialTiktok} onChange={(e) => setSocialTiktok(e.target.value)}
                      placeholder="https://tiktok.com/@yourhandle" data-testid="input-social-tiktok"
                      className="bg-white/[0.07] border-white/15 text-white placeholder:text-white/20" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-white/60 flex items-center gap-1.5"><SiFacebook className="h-3.5 w-3.5 text-blue-500" /> Facebook</Label>
                    <Input value={socialFacebook} onChange={(e) => setSocialFacebook(e.target.value)}
                      placeholder="https://facebook.com/yourpage" data-testid="input-social-facebook"
                      className="bg-white/[0.07] border-white/15 text-white placeholder:text-white/20" />
                  </div>
                </div>

                {/* Custom CTA links */}
                <div className="pt-2 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold text-white">Custom Links</p>
                      <p className="text-[11px] text-white/40 mt-0.5">Merch store, booking site, official website — up to 5 links shown as buttons on your profile.</p>
                    </div>
                    {customLinks.length < 5 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="border-orange-500/30 text-orange-300 hover:bg-orange-500/10 text-xs h-7 px-2"
                        onClick={() => setCustomLinks([...customLinks, { label: "", url: "" }])}
                      >
                        + Add link
                      </Button>
                    )}
                  </div>
                  {customLinks.length === 0 && (
                    <p className="text-xs text-white/25 italic">No custom links yet. Click "Add link" to add your first one.</p>
                  )}
                  {customLinks.map((link, i) => (
                    <div key={i} className="flex gap-2 items-start">
                      <div className="flex-1 grid grid-cols-1 sm:grid-cols-[1fr_2fr] gap-2">
                        <Input
                          value={link.label}
                          onChange={(e) => setCustomLinks(customLinks.map((l, j) => j === i ? { ...l, label: e.target.value } : l))}
                          placeholder="Label (e.g. Book Me)"
                          maxLength={30}
                          className="bg-white/[0.07] border-white/15 text-white placeholder:text-white/20 text-sm"
                        />
                        <Input
                          value={link.url}
                          onChange={(e) => setCustomLinks(customLinks.map((l, j) => j === i ? { ...l, url: e.target.value } : l))}
                          placeholder="https://yoursite.com"
                          className="bg-white/[0.07] border-white/15 text-white placeholder:text-white/20 text-sm"
                        />
                      </div>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-9 w-9 text-white/30 hover:text-red-400 hover:bg-red-400/10 flex-shrink-0"
                        onClick={() => setCustomLinks(customLinks.filter((_, j) => j !== i))}
                        aria-label="Remove link"
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
                {!demoMode && (
                  <>
                    <OCAccountPanel
                      returnTo="/thequest/dashboard"
                      demoMode={demoMode}
                      referralAudience="artist"
                    />
                  </>
                )}
              </div>

              <div className="space-y-4 rounded-md bg-white/[0.03] border border-white/10 p-5">
                <div className="flex items-center gap-2 border-b border-white/10 pb-3">
                  <Palette className="h-5 w-5 text-orange-400" />
                  <div>
                    <Label className="text-white text-sm font-semibold">Profile Page Customization</Label>
                    <p className="text-xs text-white/40 mt-0.5">Customize the look of your public contestant page.</p>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <Label className="text-white/70 text-xs font-medium uppercase" style={{ letterSpacing: "1px" }}>Accent Color</Label>
                    <ColorWheelPicker value={profileColor} onChange={setProfileColor} />
                  </div>
                  <div className="space-y-3">
                    <Label className="text-white/70 text-xs font-medium uppercase" style={{ letterSpacing: "1px" }}>Background Image</Label>
                    <p className="text-[11px] text-white/40">Upload a JPEG image to use as your profile page background.</p>
                    <input
                      ref={bgImageInputRef}
                      type="file"
                      accept=".jpg,.jpeg"
                      className="hidden"
                      onChange={handleBgImageUpload}
                      data-testid="input-bg-image-file"
                    />
                    {profileBgImage ? (
                      <div className="space-y-2">
                        <div className="relative rounded-md overflow-hidden border border-white/10 h-28">
                          <img src={profileBgImage} alt="Background" className="w-full h-full object-cover" />
                          <div className="absolute inset-0 bg-black/30" />
                        </div>
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            variant="ghost"
                            className="text-white/60 text-xs flex-1 border border-white/10"
                            onClick={() => bgImageInputRef.current?.click()}
                            disabled={bgImageUploading}
                            data-testid="button-change-bg"
                          >
                            {bgImageUploading ? <Loader2 className="h-3 w-3 mr-1.5 animate-spin" /> : <ImagePlus className="h-3 w-3 mr-1.5" />}
                            Change
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            className="text-red-400/70 text-xs border border-white/10"
                            onClick={() => setProfileBgImage("")}
                            data-testid="button-remove-bg"
                          >
                            <X className="h-3 w-3 mr-1" /> Remove
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => bgImageInputRef.current?.click()}
                        disabled={bgImageUploading}
                        className="w-full h-28 rounded-md border-2 border-dashed border-white/15 flex flex-col items-center justify-center gap-2 transition-colors hover:border-white/30 hover:bg-white/[0.02] cursor-pointer disabled:opacity-50"
                        data-testid="button-upload-bg"
                      >
                        {bgImageUploading ? (
                          <Loader2 className="h-6 w-6 text-white/30 animate-spin" />
                        ) : (
                          <Upload className="h-6 w-6 text-white/30" />
                        )}
                        <span className="text-xs text-white/40">{bgImageUploading ? "Uploading..." : "Click to upload JPEG"}</span>
                        <span className="text-[10px] text-white/20">.jpg or .jpeg only</span>
                      </button>
                    )}
                  </div>
                </div>
                <div className="rounded-md overflow-hidden border border-white/10 h-24 relative mt-1" data-testid="profile-preview">
                  {profileBgImage && (
                    <img src={profileBgImage} alt="" className="absolute inset-0 w-full h-full object-cover opacity-30" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-r from-black/80 to-black/40" />
                  <div className="relative h-full flex items-center px-4 gap-3">
                    <div className="w-12 h-12 rounded-full flex-shrink-0" style={{ backgroundColor: profileColor, opacity: 0.9 }} />
                    <div>
                      <p className="text-sm font-bold" style={{ color: profileColor }}>{displayName || "Your Name"}</p>
                      <p className="text-[10px] text-white/50 uppercase" style={{ letterSpacing: "2px" }}>Live Preview</p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="hidden lg:flex flex-wrap gap-3">
                <Button onClick={() => saveProfileMutation.mutate()} disabled={saveProfileMutation.isPending || !displayName.trim()}
                  data-testid="button-save-profile" className="bg-gradient-to-r from-orange-500 to-amber-500 border-0 text-white">
                  <Save className="h-4 w-4 mr-2" />
                  {saveProfileMutation.isPending ? "Saving..." : "Save Profile"}
                </Button>
                {profile && (
                  <a href={`/thequest/${slugifyWithId(profile.stageName || profile.displayName, profile.id)}`} target="_blank" rel="noopener noreferrer">
                    <Button variant="outline" data-testid="button-view-profile"
                      className="border-white/20 text-white/70 hover:text-white hover:border-white/40">
                      <ExternalLink className="h-4 w-4 mr-2" />
                      View Profile
                    </Button>
                  </a>
                )}
              </div>

              {/* Sticky save bar — mobile only, hidden on desktop via CSS */}
              <div className="mobile-sticky-bar">
                <div className="flex items-center gap-3">
                  <Button onClick={() => saveProfileMutation.mutate()} disabled={saveProfileMutation.isPending || !displayName.trim()}
                    data-testid="button-save-profile-mobile" className="flex-1 bg-gradient-to-r from-orange-500 to-amber-500 border-0 text-white min-h-[48px] text-base">
                    <Save className="h-4 w-4 mr-2" />
                    {saveProfileMutation.isPending ? "Saving..." : "Save Profile"}
                  </Button>
                  {profile && (
                    <a href={`/thequest/${slugifyWithId(profile.stageName || profile.displayName, profile.id)}`} target="_blank" rel="noopener noreferrer">
                      <Button variant="outline" data-testid="button-view-profile-mobile"
                        className="border-white/20 text-white/70 min-h-[48px]">
                        <ExternalLink className="h-4 w-4" />
                      </Button>
                    </a>
                  )}
                </div>
              </div>
            </div>
          </TabsContent>

           <TabsContent value="analytics">
             <OwnerAnalyticsPanel />
           </TabsContent>

           <TabsContent value="earnings">
            <div className="space-y-5">

              {/* How earnings work — always visible banner */}
              <div className="rounded-2xl border border-orange-500/20 bg-orange-500/[0.06] p-5">
                <div className="flex items-start gap-3">
                  <Wallet className="h-5 w-5 text-orange-300 mt-0.5 flex-shrink-0" />
                  <div>
                    <p className="text-sm font-semibold text-white">How your earnings work</p>
                    <p className="mt-1 text-sm text-white/55 leading-relaxed">
                      When you place in a competition with payouts, The Quest records your prize in this section. Once your payout is approved, we send it to you manually — you'll see the status update below. <span className="text-white/40">No action is needed on your end unless we reach out.</span>
                    </p>
                  </div>
                </div>
              </div>

              {/* Four stat cards */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  {
                    label: "Total earned",
                    hint: "Your full prize amount before any deductions",
                    cents: financialOverview?.earnings?.grossCents,
                    highlight: false,
                  },
                  {
                    label: "Coming your way",
                    hint: "The next payment scheduled for you",
                    cents: financialOverview?.earnings?.nextPayoutCents,
                    highlight: true,
                  },
                  {
                    label: "Waiting on approval",
                    hint: "Earnings that are being reviewed before payout",
                    cents: financialOverview?.earnings?.pendingCents,
                    highlight: false,
                  },
                  {
                    label: "Already paid to you",
                    hint: "Money you've already received from The Quest",
                    cents: financialOverview?.earnings?.paidCents,
                    highlight: false,
                  },
                ].map(({ label, hint, cents, highlight }) => (
                  <div key={label} className={`rounded-xl border p-4 ${highlight && Number(cents || 0) > 0 ? "border-orange-500/40 bg-orange-500/[0.08]" : "border-white/10 bg-white/[0.04]"}`}>
                    <p className={`text-2xl font-bold tabular-nums ${highlight && Number(cents || 0) > 0 ? "text-orange-300" : "text-white"}`}>
                      ${((Number(cents || 0)) / 100).toFixed(2)}
                    </p>
                    <p className="mt-1 text-xs font-medium text-white/70">{label}</p>
                    <p className="mt-1 text-[11px] text-white/35 leading-snug">{hint}</p>
                  </div>
                ))}
              </div>

              <div className="grid gap-3 rounded-xl border border-orange-400/20 bg-orange-400/[0.04] p-4 sm:grid-cols-3" data-testid="earnings-nonprofit-summary">
                <div>
                  <p className="text-xs text-white/45">Your nonprofit rate</p>
                  <p className="mt-1 text-lg font-semibold text-orange-200">
                    {currentNonprofitRate}%{financialOverview?.earnings?.charityRateSource === "default" || !savedNonprofitDeclaration.contributionRate ? " · default" : ""}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-white/45">Recorded nonprofit allocation</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums text-white">${(recordedNonprofitCents / 100).toFixed(2)}</p>
                </div>
                <div>
                  <p className="text-xs text-white/45">Estimated at your current rate</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums text-white">${(estimatedNonprofitCents / 100).toFixed(2)}</p>
                </div>
                <p className="text-xs leading-relaxed text-white/45 sm:col-span-3">
                  {savedNonprofitName
                    ? `${demoMode ? "Sample recipient (demo only)" : "Recipient"}: ${savedNonprofitName}. Estimates become recorded allocations when a payout is prepared.`
                    : "No recipient selected. Choose your nonprofit in the declaration below; the 10% default is a rate, not a preselected organization."}
                </p>
              </div>

              {/* Zero-state — no earnings yet */}
              {(!financialOverview?.competitions || financialOverview.competitions.length === 0 || financialOverview.competitions.every((c: any) => !c.contestants?.length)) && (
                <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-8 text-center">
                  <Trophy className="h-10 w-10 text-white/20 mx-auto mb-3" />
                  <p className="text-sm font-medium text-white/60">No prize money yet</p>
                  <p className="mt-1 text-xs text-white/35 max-w-xs mx-auto">
                    Earnings are added here after a competition ends and placements are confirmed. Keep competing — your first payout could be right around the corner.
                  </p>
                </div>
              )}

              {/* Per-competition breakdown */}
              {financialOverview?.competitions && financialOverview.competitions.some((c: any) => c.contestants?.length) && (
                <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
                  <div className="flex items-center justify-between gap-3 mb-4">
                    <div>
                      <h3 className="text-sm font-semibold text-white">Your competition results</h3>
                      <p className="mt-0.5 text-xs text-white/40">One row per competition you've entered. Earnings are added after the competition closes.</p>
                    </div>
                  </div>
                  <div className="space-y-3">
                    {financialOverview.competitions.map((competition: any) => {
                      const contestant = competition.contestants?.[0];
                      if (!contestant) return null;
                      const earningsCents = Number(contestant.earningsCents ?? contestant.grossCents ?? 0);
                      const contestantRate = effectiveNonprofitContributionRate(
                        contestant.nonprofitPercentage ?? savedNonprofitDeclaration.contributionRate,
                      ) ?? currentNonprofitRate;
                      const recordedCents = Number(contestant.nonprofitCents || 0);
                      const estimatedCents = Number(contestant.estimatedNonprofitCents
                        ?? nonprofitAllocationCents(earningsCents, contestantRate));
                      const totalVotes = (contestant.freeVoteCount ?? 0) + (contestant.paidVoteCount ?? 0);
                      const hasEarnings = earningsCents > 0;
                      return (
                        <div key={competition.competitionId} className={`rounded-xl border p-4 ${hasEarnings ? "border-orange-500/25 bg-orange-500/[0.04]" : "border-white/10 bg-black/20"}`}>
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="text-sm font-semibold text-white">{competition.title}</p>
                                <Badge variant="outline" className="border-white/15 text-[10px] text-white/45 capitalize">{competition.status || "active"}</Badge>
                              </div>
                              {/* Vote counts — plain language */}
                              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/45">
                                <span>🗳 <b className="text-white">{totalVotes.toLocaleString()}</b> total votes</span>
                                {(contestant.freeVoteCount ?? 0) > 0 && <span>{contestant.freeVoteCount} free</span>}
                                {(contestant.paidVoteCount ?? 0) > 0 && <span className="text-orange-300/70">{contestant.paidVoteCount} paid</span>}
                              </div>
                            </div>
                            <div className="text-left sm:text-right flex-shrink-0">
                              <p className={`text-lg font-bold tabular-nums ${hasEarnings ? "text-orange-300" : "text-white/40"}`}>
                                ${(earningsCents / 100).toFixed(2)}
                              </p>
                              <p className="text-[11px] text-white/35 mt-0.5">
                                {hasEarnings ? "your prize share" : "no prize recorded yet"}
                              </p>
                            </div>
                          </div>
                          {/* Payout status row */}
                          {contestant.payoutEntries && contestant.payoutEntries.length > 0 && (
                            <div className="mt-3 border-t border-white/[0.07] pt-3 space-y-1.5">
                              {contestant.payoutEntries.map((entry: any) => (
                                <div key={entry.id} className="flex items-center justify-between gap-3 text-xs">
                                  <div className="flex items-center gap-2">
                                    <span className={`inline-block h-2 w-2 rounded-full flex-shrink-0 ${
                                      entry.status === "paid" ? "bg-green-400" :
                                      entry.status === "approved" ? "bg-blue-400" :
                                      entry.status === "blocked" ? "bg-red-400" : "bg-amber-400"
                                    }`} />
                                    <span className="text-white/55 capitalize">{
                                      entry.status === "paid" ? "Paid to you" :
                                      entry.status === "approved" ? "Approved — payment being arranged" :
                                      entry.status === "pending_approval" ? "Waiting on approval" :
                                      entry.status === "blocked" ? `On hold${entry.blockedReason ? `: ${entry.blockedReason}` : ""}` :
                                      entry.status
                                    }</span>
                                  </div>
                                  <span className="text-white tabular-nums">${((Number(entry.netCents || 0)) / 100).toFixed(2)}</span>
                                </div>
                              ))}
                            </div>
                          )}
                          {/* No payout yet explanation */}
                          {(!contestant.payoutEntries || contestant.payoutEntries.length === 0) && hasEarnings && (
                            <p className="mt-2 text-[11px] text-white/35">Payout details will appear here once this competition closes and results are finalized.</p>
                          )}
                          <div className="mt-3 flex flex-col gap-1 rounded-md border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs sm:flex-row sm:items-center sm:justify-between">
                            <span className="text-white/55">
                              {recordedCents > 0 ? "Recorded nonprofit allocation" : "Estimated nonprofit contribution"}
                              {" · "}{contestantRate}%{contestant.nonprofitRateSource === "default" || (!savedNonprofitDeclaration.contributionRate && contestant.nonprofitPercentage == null) ? " default" : ""}
                            </span>
                            <b className="tabular-nums text-white">
                              ${((recordedCents > 0 ? recordedCents : estimatedCents) / 100).toFixed(2)}
                            </b>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Payout / direct deposit info */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] overflow-hidden">
                {/* Header */}
                <div className="px-5 pt-5 pb-4 border-b border-white/8">
                  <div className="flex items-center gap-2 mb-1">
                    <Lock className="h-4 w-4 text-orange-400" />
                    <p className="text-sm font-semibold text-white">Direct deposit info</p>
                    {hasSavedPayout && (
                      <span className="ml-auto flex items-center gap-1 text-[10px] text-green-400 bg-green-500/10 border border-green-500/20 rounded-full px-2 py-0.5">
                        <ShieldCheck className="h-3 w-3" /> On file
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-white/45 leading-relaxed">
                    Your bank details are stored securely and are only accessible to platform administrators when processing your payout. They are never shared with third parties.
                  </p>
                  {/* Trust badges */}
                  <div className="flex flex-wrap gap-3 mt-3">
                    {[
                      { icon: ShieldCheck, label: "Admin-only access" },
                      { icon: Lock,        label: "Encrypted at rest" },
                      { icon: EyeOff,      label: "Never shared" },
                    ].map(({ icon: Icon, label }) => (
                      <span key={label} className="flex items-center gap-1 text-[10px] text-white/35 uppercase tracking-wide">
                        <Icon className="h-3 w-3 text-orange-400/60" />{label}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="px-5 py-5 space-y-5">
                  {/* LOCKED — show masked info + re-auth prompt */}
                  {payoutLocked && hasSavedPayout ? (
                    <div className="space-y-4">
                      {/* Masked summary */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {[
                          { label: "Routing number", value: `••••• ${savedPayoutInfo.routingNumber?.slice(-4) ?? "••••"}` },
                          { label: "Account number", value: `••••• ${savedPayoutInfo.accountNumber?.slice(-4) ?? "••••"}` },
                          { label: "Account type",   value: savedPayoutInfo.accountType ?? "—" },
                        ].map(({ label, value }) => (
                          <div key={label} className="rounded-lg border border-white/8 bg-white/[0.03] px-4 py-3">
                            <p className="text-[10px] uppercase tracking-wider text-white/35 mb-1">{label}</p>
                            <p className="font-mono text-white/70 text-sm capitalize tracking-wider">{value}</p>
                          </div>
                        ))}
                      </div>
                      <p className="text-xs text-white/35">
                        Name on account: <span className="text-white/55">{savedPayoutInfo.legalName || "—"}</span>
                      </p>

                      {/* Re-auth gate */}
                      <div className="rounded-xl border border-orange-500/15 bg-orange-500/5 px-4 py-4 space-y-3">
                        <p className="text-xs text-white/60 flex items-center gap-1.5">
                          <Lock className="h-3.5 w-3.5 text-orange-400" />
                          To update your bank info, confirm your account password first.
                        </p>
                        <div className="flex gap-2">
                          <Input
                            type="password"
                            value={payoutReauthPassword}
                            onChange={(e) => { setPayoutReauthPassword(e.target.value); setPayoutReauthError(""); }}
                            onKeyDown={(e) => e.key === "Enter" && payoutReauthPassword && handlePayoutReauth()}
                            placeholder="Your account password"
                            className="bg-white/[0.07] border-white/15 text-white placeholder:text-white/20"
                          />
                          <Button
                            onClick={handlePayoutReauth}
                            disabled={payoutReauthLoading || !payoutReauthPassword}
                            className="bg-gradient-to-r from-orange-500 to-amber-500 border-0 text-white shrink-0"
                          >
                            {payoutReauthLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Confirm"}
                          </Button>
                        </div>
                        {payoutReauthError && (
                          <p className="text-xs text-red-400 flex items-center gap-1">
                            <AlertTriangle className="h-3.5 w-3.5" />{payoutReauthError}
                          </p>
                        )}
                      </div>
                    </div>
                  ) : (
                    /* UNLOCKED — full editable form */
                    <>
                      {hasSavedPayout && (
                        <div className="flex items-center gap-2 rounded-lg border border-orange-500/20 bg-orange-500/5 px-4 py-3 text-xs text-orange-300">
                          <AlertTriangle className="h-4 w-4 flex-shrink-0" />
                          You are editing your saved bank info. Changes will take effect on your next payout.
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <Label className="text-white/60 text-xs uppercase tracking-wider">Routing number</Label>
                          <Input
                            value={payoutRoutingNumber}
                            onChange={(e) => setPayoutRoutingNumber(e.target.value.replace(/\D/g, "").slice(0, 9))}
                            placeholder="9-digit routing number"
                            inputMode="numeric"
                            className="bg-white/[0.07] border-white/15 text-white placeholder:text-white/20 font-mono tracking-wider"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-white/60 text-xs uppercase tracking-wider">Account number</Label>
                          <Input
                            value={payoutAccountNumber}
                            onChange={(e) => setPayoutAccountNumber(e.target.value.replace(/\D/g, "").slice(0, 17))}
                            placeholder="Account number"
                            inputMode="numeric"
                            className="bg-white/[0.07] border-white/15 text-white placeholder:text-white/20 font-mono tracking-wider"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <Label className="text-white/60 text-xs uppercase tracking-wider">Account type</Label>
                          <div className="flex gap-2">
                            {["checking", "savings"].map((type) => (
                              <button
                                key={type}
                                type="button"
                                onClick={() => setPayoutAccountType(type)}
                                className={`flex-1 rounded-lg border py-2.5 text-sm font-semibold capitalize transition-colors ${payoutAccountType === type ? "border-orange-500 bg-orange-500/10 text-orange-300" : "border-white/10 bg-white/[0.03] text-white/60 hover:border-white/25"}`}
                              >
                                {type}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-white/60 text-xs uppercase tracking-wider">Legal name on account</Label>
                          <Input
                            value={payoutLegalName}
                            onChange={(e) => setPayoutLegalName(e.target.value)}
                            placeholder="Name exactly as it appears on your account"
                            className="bg-white/[0.07] border-white/15 text-white placeholder:text-white/20"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-3">
                        <Button
                          onClick={handleSavePayoutInfo}
                          disabled={payoutSaving || !payoutRoutingNumber.trim() || !payoutAccountNumber.trim() || !payoutLegalName.trim()}
                          className="bg-gradient-to-r from-orange-500 to-amber-500 border-0 text-white"
                        >
                          {payoutSaving
                            ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Saving…</>
                            : <><Check className="h-4 w-4 mr-2" />Save bank info</>}
                        </Button>
                        {hasSavedPayout && (
                          <Button variant="ghost" onClick={() => { setPayoutLocked(true); setPayoutReauthPassword(""); setPayoutReauthError(""); }} className="text-white/40 hover:text-white">
                            Cancel
                          </Button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Required nonprofit declaration */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] overflow-hidden">
                <div className="px-5 pt-5 pb-3">
                  <p className="text-sm font-semibold text-white">Required nonprofit declaration</p>
                  <p className="mt-1 text-xs text-white/45 leading-relaxed">
                    To qualify for prize earnings, name a nonprofit and acknowledge the required contestant contribution. You may save incomplete organization details and finish them later; payouts remain blocked until the name and acknowledgment are saved.
                  </p>
                </div>
                <div className="px-5 pb-5 space-y-4">
                  <NonprofitDeclarationForm value={nonprofitDeclaration} onChange={setNonprofitDeclaration} level="contestant" />
                  <div className="flex items-center gap-3 pt-1">
                    <Button
                      onClick={() => saveProfileMutation.mutate()}
                      disabled={saveProfileMutation.isPending || !displayName.trim()}
                      className="bg-gradient-to-r from-orange-500 to-amber-500 border-0 text-white"
                      data-testid="button-save-nonprofit"
                    >
                      {saveProfileMutation.isPending
                        ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Saving…</>
                        : <><Check className="h-4 w-4 mr-2" />Save nonprofit declaration</>}
                    </Button>
                    {hasSavedNonprofitDeclaration && (
                      <span className="text-xs text-green-400 flex items-center gap-1">
                        <Check className="h-3 w-3" /> Ready for prize eligibility
                      </span>
                    )}
                  </div>
                </div>
              </div>

            </div>
          </TabsContent>

            <TabsContent value="tax" forceMount className="data-[state=inactive]:hidden">
              <ContestantTaxSettings onOpenTaxDetails={() => setActiveSection("tax")} />
           </TabsContent>

          <TabsContent value="media">
            {!profile ? (
              <div className="rounded-md bg-white/[0.06] border border-white/12 p-6 text-center">
                <User className="h-10 w-10 text-white/20 mx-auto mb-3" />
                <h3 className="font-semibold mb-1">Create Your Profile First</h3>
                <p className="text-sm text-white/40">You need a talent profile before uploading media.</p>
              </div>
            ) : appliedContests.length === 0 ? (
              <div className="rounded-md bg-white/[0.06] border border-white/12 p-6 text-center">
                <Trophy className="h-10 w-10 text-white/20 mx-auto mb-3" />
                <h3 className="font-semibold mb-1">No Competitions Yet</h3>
                <p className="text-sm text-white/40">Apply to a competition in the Competitions tab first, then come back here to upload your photos and videos.</p>
              </div>
            ) : (
              <div className="space-y-6">
                {appliedContests.length > 1 ? (
                  <div className="rounded-md bg-white/[0.06] border border-white/12 p-4">
                    <Label className="text-white/60 mb-2 block">Select Competition</Label>
                    <Select value={selectedCompId} onValueChange={setSelectedCompId}>
                      <SelectTrigger className="bg-white/[0.07] border-white/15 text-white" data-testid="select-competition">
                        <SelectValue placeholder="Choose a competition to manage media..." />
                      </SelectTrigger>
                      <SelectContent className="bg-zinc-900 border-white/10">
                        {appliedContests.map((c: any) => (
                          <SelectItem key={c.competitionId} value={String(c.competitionId)} className="text-white">
                            {c.competitionTitle || `Competition #${c.competitionId}`}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : appliedContests.length === 1 ? (
                  <div className="rounded-md bg-gradient-to-r from-orange-500/10 to-amber-500/10 border border-orange-500/20 p-4 flex items-center gap-3">
                    <Trophy className="h-5 w-5 text-orange-400 shrink-0" />
                    <div>
                      <p className="font-semibold text-white">{appliedContests[0].competitionTitle || `Competition #${appliedContests[0].competitionId}`}</p>
                      <p className="text-xs text-white/40">Upload your photos and videos for this competition below</p>
                    </div>
                  </div>
                ) : null}

                <section className="rounded-md border border-white/12 bg-white/[0.06] p-5 space-y-4" data-testid="competition-video-library">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <h3 className="flex items-center gap-2 text-base font-semibold text-white">
                        <Video className="h-5 w-5 text-orange-400" /> Videos by competition
                      </h3>
                      <p className="mt-1 max-w-2xl text-xs leading-relaxed text-white/45">
                        Each approved competition has one video slot. Uploading a replacement changes only that competition&apos;s video.
                      </p>
                    </div>
                    <Button
                      onClick={() => openVideoUploadDialog()}
                      disabled={!approvedContests.length || videoUploading}
                      className="shrink-0 bg-gradient-to-r from-orange-500 to-amber-500 border-0 text-white"
                      data-testid="button-upload-competition-video"
                    >
                      <Upload className="h-4 w-4 mr-2" /> Upload to a competition
                    </Button>
                  </div>

                  <input
                    ref={videoInputRef}
                    type="file"
                    accept="video/*"
                    className="hidden"
                    onChange={handleVideoUpload}
                    data-testid="input-video-file"
                  />

                  {approvedContests.length === 0 ? (
                    <div className="rounded-md border border-dashed border-white/15 bg-black/15 px-4 py-6 text-center">
                      <p className="text-sm text-white/65">No approved competition entries yet.</p>
                      <p className="mt-1 text-xs text-white/40">One video slot becomes available for each competition you enter.</p>
                      <Button variant="outline" onClick={() => setActiveSection("competitions")} className="mt-4 border-white/15 text-white/75">
                        Browse competitions
                      </Button>
                    </div>
                  ) : (
                    <div className="grid gap-3 md:grid-cols-2">
                      {approvedContests.map((contest: any, index: number) => {
                        const query = competitionVideoQueries[index];
                        const videos = (query?.data as any[] | undefined) || [];
                        const video = videos[0];
                        const competitionId = Number(contest.competitionId);
                        return (
                          <article key={competitionId} className="overflow-hidden rounded-md border border-white/10 bg-black/20" data-testid={`competition-video-${competitionId}`}>
                            <div className="grid grid-cols-[112px_minmax(0,1fr)] gap-3 p-3 sm:grid-cols-[144px_minmax(0,1fr)]">
                              <div className="aspect-video overflow-hidden rounded bg-black/40">
                                {query?.isLoading ? (
                                  <div className="flex h-full items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-orange-400" /></div>
                                ) : video?.thumbnail ? (
                                  <img src={video.thumbnail} alt="" className="h-full w-full object-cover" loading="lazy" />
                                ) : (
                                  <div className="flex h-full items-center justify-center"><Video className="h-7 w-7 text-white/20" /></div>
                                )}
                              </div>
                              <div className="min-w-0 py-0.5">
                                <p className="truncate text-sm font-semibold text-white">
                                  {contest.competitionTitle || `Competition #${competitionId}`}
                                </p>
                                {query?.isError ? (
                                  <p className="mt-1 text-xs text-red-300">Could not load this competition&apos;s video.</p>
                                ) : video ? (
                                  <>
                                    <p className="mt-1 truncate text-xs text-white/60">{video.name || "Competition video"}</p>
                                    <Badge className={`mt-2 border-0 text-[10px] ${video.status === "available" ? "bg-green-500/20 text-green-300" : "bg-amber-500/20 text-amber-200"}`}>
                                      {video.status === "available" ? "Ready" : "Processing"}
                                    </Badge>
                                  </>
                                ) : !query?.isLoading ? (
                                  <p className="mt-1 text-xs text-white/40">No video added for this competition yet.</p>
                                ) : null}
                              </div>
                            </div>
                            <div className="flex flex-wrap justify-end gap-2 border-t border-white/10 px-3 py-2.5">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setSelectedCompId(String(competitionId))}
                                className="text-white/70"
                                data-testid={`button-view-competition-video-${competitionId}`}
                              >
                                View details
                              </Button>
                              <Button
                                size="sm"
                                onClick={() => openVideoUploadDialog(competitionId)}
                                disabled={videoUploading || query?.isLoading || query?.isError}
                                className="bg-orange-500 text-white hover:bg-orange-400"
                                data-testid={`button-replace-competition-video-${competitionId}`}
                              >
                                <Upload className="mr-2 h-3.5 w-3.5" /> {video ? "Replace video" : "Add video"}
                              </Button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                  {approvedContests.length > 0 && (
                    <div className="flex flex-col gap-2 border-t border-white/10 pt-3 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-xs text-white/45">Need another video slot? Enter another competition to add another competition-specific video.</p>
                      <Button variant="outline" size="sm" onClick={() => setActiveSection("competitions")} className="w-fit border-white/15 text-white/75">
                        Browse competitions
                      </Button>
                    </div>
                  )}
                </section>

                <Dialog open={videoUploadDialogOpen} onOpenChange={setVideoUploadDialogOpen}>
                  <DialogContent className="max-w-lg border-white/10 bg-[#111] text-white">
                    <DialogHeader>
                      <DialogTitle>Choose where this video belongs</DialogTitle>
                      <DialogDescription className="text-white/55">
                        Each approved competition has one video slot. A replacement affects only the competition selected here.
                      </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4">
                      <div className="space-y-2">
                        <Label htmlFor="video-target-competition">Competition</Label>
                        <Select value={videoTargetCompId} onValueChange={(value) => {
                          setVideoTargetCompId(value);
                          setSelectedCompId(value);
                        }}>
                          <SelectTrigger id="video-target-competition" className="border-white/15 bg-white/[0.06] text-white" data-testid="select-video-target-competition">
                            <SelectValue placeholder="Choose a competition" />
                          </SelectTrigger>
                          <SelectContent className="border-white/10 bg-zinc-900">
                            {approvedContests.map((contest: any) => (
                              <SelectItem key={contest.competitionId} value={String(contest.competitionId)} className="text-white">
                                {contest.competitionTitle || `Competition #${contest.competitionId}`}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      {videoTargetCompId && (
                        <div className={`rounded-md border p-3 text-sm ${videoTargetHasVideo ? "border-amber-400/25 bg-amber-400/[0.06] text-amber-100" : "border-white/10 bg-white/[0.03] text-white/65"}`}>
                          {videoTargetQuery?.isLoading ? (
                            "Checking the current competition video…"
                          ) : videoTargetQuery?.isError ? (
                            "The current video could not be checked. Try again before uploading."
                          ) : videoTargetHasVideo ? (
                            <>This will replace the current video for <strong>{approvedContests[videoTargetIndex]?.competitionTitle}</strong>. Videos for your other competitions will not change.</>
                          ) : (
                            <>This video will be added only to <strong>{approvedContests[videoTargetIndex]?.competitionTitle}</strong>.</>
                          )}
                        </div>
                      )}
                      <div className="space-y-2">
                        <Label htmlFor="input-video-title">Video title (optional)</Label>
                        <Input
                          id="input-video-title"
                          value={videoTitle}
                          onChange={(event) => setVideoTitle(event.target.value)}
                          disabled={videoUploading}
                          maxLength={120}
                          placeholder="Leave blank to use your contestant name"
                          className="border-white/15 bg-black/20 text-white placeholder:text-white/30"
                          data-testid="input-video-title"
                        />
                        <p className="text-xs text-white/40">Your contestant name stays first. The selected file name and extension are never used.</p>
                      </div>
                    </div>
                    <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
                      <Button variant="ghost" onClick={() => setVideoUploadDialogOpen(false)} className="text-white/65">Cancel</Button>
                      <Button
                        onClick={() => videoInputRef.current?.click()}
                        disabled={!videoTargetCompId || videoTargetIndex < 0 || videoTargetQuery?.isLoading || videoTargetQuery?.isError || videoUploading}
                        className="bg-gradient-to-r from-orange-500 to-amber-500 border-0 text-white"
                        data-testid="button-confirm-video-upload"
                      >
                        <Upload className="mr-2 h-4 w-4" /> {videoTargetHasVideo ? "Choose replacement video" : "Choose video file"}
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>

                {selectedCompId && (
                  <ContestantStagePanel competitionId={Number(selectedCompId)} />
                )}

                {selectedCompId && (
                  <>
                    <div className="rounded-md bg-white/[0.06] border border-white/12 p-6 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <Label className="flex items-center gap-2 text-white/80 text-base font-semibold">
                          <ImageIcon className="h-5 w-5 text-orange-400" /> Photos
                        </Label>
                        <div>
                          <input
                            ref={imageInputRef}
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={handleImageUpload}
                            data-testid="input-image-file"
                          />
                          <Button
                            onClick={() => imageInputRef.current?.click()}
                            disabled={imageUploading}
                            data-testid="button-upload-image"
                            className="bg-gradient-to-r from-orange-500 to-amber-500 border-0 text-white"
                          >
                            {imageUploading ? (
                              <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Uploading...</>
                            ) : (
                              <><Upload className="h-4 w-4 mr-2" /> Upload Photo</>
                            )}
                          </Button>
                        </div>
                      </div>
                      <p className="text-xs text-white/30">Photos are uploaded to Google Drive in your competition folder.</p>

                      {imageUploading && (
                        <div className="flex items-center gap-3 bg-orange-500/10 border border-orange-500/20 rounded-md px-4 py-3" data-testid="status-image-uploading">
                          <Loader2 className="h-5 w-5 animate-spin text-orange-400 flex-shrink-0" />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-orange-300">{uploadStatus || "Uploading..."}</p>
                            <p className="text-xs text-white/40 mt-0.5">Please wait, do not close this page</p>
                          </div>
                        </div>
                      )}

                      {uploadError?.type === "image" && (
                        <div className="flex items-start gap-3 bg-red-500/10 border border-red-500/20 rounded-md px-4 py-3" data-testid="error-image-upload">
                          <X className="h-5 w-5 text-red-400 flex-shrink-0 mt-0.5" />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-red-300">Photo upload failed</p>
                            <p className="text-xs text-red-400/70 mt-0.5">{uploadError.message}</p>
                          </div>
                          <button onClick={() => setUploadError(null)} className="text-white/30 hover:text-white/60 flex-shrink-0" data-testid="button-dismiss-image-error">
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      )}

                      {imagesLoading ? (
                        <div className="flex items-center justify-center py-8">
                          <Loader2 className="h-6 w-6 animate-spin text-orange-400" />
                        </div>
                      ) : driveImages && driveImages.length > 0 ? (
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                          {driveImages.map((img: any) => (
                            <div key={img.id} className="relative group rounded-md overflow-visible bg-white/5 aspect-square">
                              <img
                                src={img.imageUrl}
                                alt={img.name || "Photo"}
                                className="w-full h-full object-cover rounded-md"
                                style={{ objectPosition: `${img.cropPosition?.x ?? 50}% ${img.cropPosition?.y ?? 50}%` }}
                                loading="lazy"
                                onError={(e) => {
                                  if (img.fallbackUrl && (e.target as HTMLImageElement).src !== img.fallbackUrl) {
                                    (e.target as HTMLImageElement).src = img.fallbackUrl;
                                  }
                                }}
                              />
                              <Button
                                type="button"
                                variant="secondary"
                                className="absolute bottom-2 left-2 min-h-9 bg-black/80 text-white hover:bg-black"
                                onClick={() => !demoMode && setEditingImageCrop({
                                  index: Number(String(img.id).replace("img-", "")),
                                  src: img.imageUrl,
                                  position: { x: img.cropPosition?.x ?? 50, y: img.cropPosition?.y ?? 50 },
                                })}
                                disabled={demoMode}
                                data-testid={`button-adjust-image-crop-${img.id}`}
                              >
                                <Crop className="mr-1.5 h-3.5 w-3.5" /> {demoMode ? "Preview only" : "Adjust view"}
                              </Button>
                              <button
                                onClick={() => deleteImageMutation.mutate(img.id)}
                                className="absolute top-1 right-1 bg-red-600/90 text-white rounded-full p-1 invisible group-hover:visible transition-all"
                                data-testid={`button-delete-image-${img.id}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="text-center py-8">
                          <ImageIcon className="h-8 w-8 text-white/10 mx-auto mb-2" />
                          <p className="text-sm text-white/30">No photos uploaded yet for this competition.</p>
                        </div>
                      )}
                      <ImageCropDialog
                        open={!!editingImageCrop}
                        onOpenChange={(open) => { if (!open && !savingImageCrop) setEditingImageCrop(null); }}
                        src={editingImageCrop?.src || ""}
                        alt={editingImageCrop ? `Framing preview for ${driveImages?.[editingImageCrop.index]?.name || "photo"}` : "Image framing preview"}
                        position={editingImageCrop?.position || { ...DEFAULT_TALENT_IMAGE_CROP_POSITION }}
                        onPositionChange={(position) => setEditingImageCrop((current) => current ? { ...current, position } : current)}
                        onSave={saveImageCrop}
                        isSaving={savingImageCrop}
                      />
                    </div>

                    <div className="rounded-md bg-white/[0.06] border border-white/12 p-6 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <Label className="flex items-center gap-2 text-white/80 text-base font-semibold">
                          <Video className="h-5 w-5 text-orange-400" /> Videos
                        </Label>
                        <Button
                          onClick={() => openVideoUploadDialog(Number(selectedCompId))}
                          disabled={videoUploading || !approvedContests.some((contest: any) => String(contest.competitionId) === selectedCompId)}
                          data-testid="button-upload-video"
                          className="bg-gradient-to-r from-orange-500 to-amber-500 border-0 text-white"
                        >
                          {videoUploading ? (
                            <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Uploading...</>
                          ) : (
                            <><Upload className="h-4 w-4 mr-2" /> Add or replace</>
                          )}
                        </Button>
                      </div>
                      {!videoUploading && (
                        <p className="text-xs text-white/30">One active video per competition. Replacing it will not change the video on your other entries.</p>
                      )}

                      {videoUploading && (
                        <div className="rounded-lg bg-black/40 border border-orange-500/30 overflow-hidden" data-testid="status-video-uploading">
                          <div className="px-4 py-3 border-b border-white/10">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <Video className="h-4 w-4 text-orange-400 flex-shrink-0" />
                                <span className="text-sm text-white/80 truncate">{videoUploadFileName}</span>
                              </div>
                              <span className="text-xs text-white/40 flex-shrink-0">{videoUploadFileSize}</span>
                            </div>
                          </div>

                          <div className="px-4 py-3 space-y-3">
                            <div className="flex items-center gap-3">
                              {videoUploadStep === "done" ? (
                                <div className="h-8 w-8 rounded-full bg-green-500/20 flex items-center justify-center flex-shrink-0">
                                  <Check className="h-4 w-4 text-green-400" />
                                </div>
                              ) : (
                                <div className="h-8 w-8 rounded-full bg-orange-500/20 flex items-center justify-center flex-shrink-0">
                                  <Loader2 className="h-4 w-4 animate-spin text-orange-400" />
                                </div>
                              )}
                              <div className="flex-1 min-w-0">
                                <p className={`text-sm font-medium ${videoUploadStep === "done" ? "text-green-300" : "text-orange-300"}`}>
                                  {videoUploadStep === "preparing" && "Preparing upload..."}
                                  {videoUploadStep === "uploading" && `Uploading to ChronicTV — ${videoUploadProgress}%`}
                                  {videoUploadStep === "finalizing" && "Processing video..."}
                                  {videoUploadStep === "done" && "Upload complete!"}
                                </p>
                                <p className="text-xs text-white/40 mt-0.5">
                                  {videoUploadStep === "preparing" && "Getting things ready, one moment..."}
                                  {videoUploadStep === "uploading" && (uploadStatus || "Transferring file...")}
                                  {videoUploadStep === "finalizing" && "Vimeo is processing your video, almost done..."}
                                  {videoUploadStep === "done" && "Your video will appear below shortly."}
                                </p>
                              </div>
                            </div>

                            <div className="space-y-1.5">
                              <Progress
                                value={videoUploadStep === "preparing" ? 0 : videoUploadProgress}
                                className={`h-3 bg-white/10 transition-all ${
                                  videoUploadStep === "done"
                                    ? "[&>div]:bg-gradient-to-r [&>div]:from-green-500 [&>div]:to-emerald-400"
                                    : "[&>div]:bg-gradient-to-r [&>div]:from-orange-500 [&>div]:to-amber-500"
                                }`}
                              />
                              <div className="flex items-center justify-between text-xs text-white/40">
                                <span>
                                  {videoUploadStep === "preparing" && "Waiting..."}
                                  {videoUploadStep === "uploading" && (videoUploadSpeed || "Calculating speed...")}
                                  {videoUploadStep === "finalizing" && "Almost there..."}
                                  {videoUploadStep === "done" && "Finished"}
                                </span>
                                <span>
                                  {videoUploadStep === "uploading" && videoUploadEta}
                                  {videoUploadStep === "done" && "100%"}
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 pt-1">
                              {["preparing", "uploading", "finalizing", "done"].map((step, i) => {
                                const steps = ["preparing", "uploading", "finalizing", "done"];
                                const currentIdx = steps.indexOf(videoUploadStep);
                                const isActive = i <= currentIdx;
                                const labels = ["Prepare", "Upload", "Process", "Done"];
                                return (
                                  <div key={step} className="flex items-center gap-1 flex-1">
                                    <div className={`h-2 w-2 rounded-full flex-shrink-0 ${
                                      isActive
                                        ? step === "done" ? "bg-green-400" : "bg-orange-400"
                                        : "bg-white/20"
                                    }`} />
                                    <span className={`text-[10px] uppercase tracking-wider ${
                                      isActive ? "text-white/60" : "text-white/20"
                                    }`}>{labels[i]}</span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>

                          {videoUploadStep !== "done" && (
                            <div className="px-4 py-2 bg-orange-500/5 border-t border-white/5">
                              <p className="text-[11px] text-white/30 text-center">Please keep this page open until the upload finishes</p>
                            </div>
                          )}
                        </div>
                      )}

                      {uploadError?.type === "video" && (
                        <div className="flex items-start gap-3 bg-red-500/10 border border-red-500/20 rounded-md px-4 py-3" data-testid="error-video-upload">
                          <X className="h-5 w-5 text-red-400 flex-shrink-0 mt-0.5" />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-red-300">Video upload failed</p>
                            <p className="text-xs text-red-400/70 mt-0.5">{uploadError.message}</p>
                          </div>
                          <button onClick={() => setUploadError(null)} className="text-white/30 hover:text-white/60 flex-shrink-0" data-testid="button-dismiss-video-error">
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      )}

                      {!approvedContests.some((contest: any) => String(contest.competitionId) === selectedCompId) ? (
                        <div className="rounded-md border border-dashed border-white/10 bg-black/15 py-8 text-center">
                          <Lock className="mx-auto mb-2 h-6 w-6 text-white/20" />
                          <p className="text-sm text-white/55">Video uploads unlock after your competition entry is approved.</p>
                        </div>
                      ) : videosLoading ? (
                        <div className="flex items-center justify-center py-8">
                          <Loader2 className="h-6 w-6 animate-spin text-orange-400" />
                        </div>
                      ) : selectedVideoQuery?.isError ? (
                        <div className="rounded-md border border-red-400/20 bg-red-400/5 px-4 py-6 text-center text-sm text-red-200">
                          Could not load this competition&apos;s video. Try again in a moment.
                        </div>
                      ) : vimeoVideos && vimeoVideos.length > 0 ? (
                        <div className="space-y-4">
                          {vimeoVideos.map((vid: any) => {
                            return (
                              <div key={vid.uri} className="rounded-md bg-white/5 border border-white/10 overflow-hidden" data-testid={`card-video-${vid.uri}`}>
                                {demoMode && vid.embedUrl ? (
                                  <div className="relative w-full" style={{ paddingTop: "56.25%" }}>
                                    <DemoVimeoPreview
                                      videoId={vid.uri}
                                      thumbnail={vid.thumbnail}
                                      title={vid.name}
                                      className="absolute inset-0 h-full w-full"
                                    />
                                  </div>
                                ) : vid.embedUrl ? (
                                  <div className="relative w-full" style={{ paddingTop: "56.25%" }}>
                                    <iframe
                                      src={buildVimeoSrc(vid.embedUrl, "title=0&byline=0&portrait=0&dnt=1") || ensureVideoLoop(vid.embedUrl)}
                                      className="absolute inset-0 w-full h-full"
                                      allow="autoplay; fullscreen; picture-in-picture"
                                      allowFullScreen
                                      title={vid.name}
                                    />
                                  </div>
                                ) : (
                                  <div className="relative w-full bg-black/60 flex items-center justify-center" style={{ paddingTop: "56.25%" }}>
                                    <div className="absolute inset-0 flex items-center justify-center">
                                      <Video className="h-12 w-12 text-white/20" />
                                    </div>
                                  </div>
                                )}
                                <div className="p-3 flex flex-wrap items-center gap-3">
                                  <div className="flex-1 min-w-0">
                                    {editingVideoUri === vid.uri ? (
                                      <div className="flex items-center gap-2">
                                        <Input
                                          value={editingVideoName}
                                          onChange={(e) => setEditingVideoName(e.target.value)}
                                          className="h-8 text-sm bg-black/40 border-orange-500/50"
                                          onKeyDown={(e) => {
                                            if (e.key === "Enter" && editingVideoName.trim()) {
                                               renameVideoMutation.mutate({ videoUri: vid.uri, name: editingVideoName.trim(), competitionId: Number(selectedCompId) });
                                            } else if (e.key === "Escape") {
                                              setEditingVideoUri(null);
                                            }
                                          }}
                                          autoFocus
                                          data-testid="input-video-rename"
                                        />
                                        <Button
                                          size="icon"
                                          variant="ghost"
                                          className="text-green-400 flex-shrink-0"
                                          onClick={() => {
                                            if (editingVideoName.trim()) {
                                               renameVideoMutation.mutate({ videoUri: vid.uri, name: editingVideoName.trim(), competitionId: Number(selectedCompId) });
                                            }
                                          }}
                                          disabled={renameVideoMutation.isPending || !editingVideoName.trim()}
                                          data-testid="button-confirm-rename"
                                        >
                                          {renameVideoMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                                        </Button>
                                        <Button
                                          size="icon"
                                          variant="ghost"
                                          className="text-white/40 flex-shrink-0"
                                          onClick={() => setEditingVideoUri(null)}
                                          data-testid="button-cancel-rename"
                                        >
                                          <X className="h-4 w-4" />
                                        </Button>
                                      </div>
                                    ) : (
                                      <div className="flex items-center gap-2">
                                        <h4 className="font-medium text-sm truncate">{vid.name}</h4>
                                        <button
                                          className="text-white/40 hover:text-orange-400 transition-colors flex-shrink-0 p-1"
                                          onClick={() => {
                                            setEditingVideoUri(vid.uri);
                                            setEditingVideoName(vid.name || "");
                                          }}
                                          data-testid={`button-edit-video-name-${vid.uri}`}
                                        >
                                          <Pencil className="h-3 w-3" />
                                        </button>
                                      </div>
                                    )}
                                    <div className="flex flex-wrap items-center gap-2 mt-1">
                                      {vid.duration > 0 && (
                                        <span className="text-xs text-white/30">{Math.floor(vid.duration / 60)}:{String(vid.duration % 60).padStart(2, "0")}</span>
                                      )}
                                      <Badge className={`border-0 text-xs ${vid.status === "available" ? "bg-green-500/20 text-green-400" : "bg-yellow-500/20 text-yellow-400"}`}>
                                        {vid.status === "available" ? "Ready" : vid.status === "uploading" ? "Uploading" : "Processing"}
                                      </Badge>
                                    </div>
                                  </div>
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    className="text-red-400 flex-shrink-0"
                                    onClick={() => deleteVideoMutation.mutate({ videoUri: vid.uri, competitionId: Number(selectedCompId) })}
                                    disabled={deleteVideoMutation.isPending}
                                    data-testid={`button-delete-video-${vid.uri}`}
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="text-center py-8">
                          <Video className="h-8 w-8 text-white/10 mx-auto mb-2" />
                          <p className="text-sm text-white/30">No videos uploaded yet for this competition.</p>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </TabsContent>

          <TabsContent value="competitions">
            {!profile ? (
              <div className="rounded-md bg-white/[0.06] border border-white/12 p-6 text-center">
                <User className="h-10 w-10 text-white/20 mx-auto mb-3" />
                <h3 className="font-semibold mb-1">Create Your Profile First</h3>
                <p className="text-sm text-white/40">You need a talent profile before applying to competitions.</p>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-stretch">
                {profile && (
                  <div className="rounded-md bg-white/[0.06] border border-white/12 p-4 h-full">
                    {hasChronicBrandsPromotion ? (
                    <>
                    <h3 className="font-bold mb-2 text-lg flex items-center gap-2">
                      <Trophy className="h-5 w-5 text-orange-400" />
                      My Promo / Referral Code
                    </h3>
                    <p className="text-sm text-white/40 mb-3">This is <strong className="text-white/70">your unique tracking code</strong>. It is automatically embedded in every link you share from this dashboard. Any time someone follows your link and donates to support votes or submits a nomination, your code is recorded and you receive credit with CB Publishing &amp; Chronic Brands USA. You can customize it to anything you like — old codes remain active if you change it.</p>
                    {editingPromoCode ? (
                      <div className="flex items-center gap-2">
                        <Input
                          value={customPromoCode}
                          onChange={(e) => setCustomPromoCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ""))}
                          placeholder="Enter custom code (3-20 chars)"
                          maxLength={20}
                          className="bg-black/50 border-white/10 text-white uppercase font-mono tracking-wider"
                          data-testid="input-promo-code"
                        />
                        <Button
                          onClick={handleSavePromoCode}
                          disabled={promoCodeSaving || customPromoCode.trim().length < 3}
                          className="bg-gradient-to-r from-orange-500 to-amber-500 border-0 text-white shrink-0"
                          data-testid="button-save-promo-code"
                        >
                          {promoCodeSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                        </Button>
                        <Button
                          variant="ghost"
                          onClick={() => setEditingPromoCode(false)}
                          className="text-white/40 shrink-0"
                          data-testid="button-cancel-promo-code"
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    ) : myRefCode?.code ? (
                      <div className="space-y-2">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 rounded bg-black/50 border border-white/5 px-3 py-2 font-mono text-orange-400 tracking-widest text-lg" data-testid="text-promo-code">
                            {myRefCode.code}
                          </div>
                          <Button
                            variant="ghost"
                            onClick={() => { setCustomPromoCode(myRefCode.code); setEditingPromoCode(true); }}
                            className="text-white/60 shrink-0"
                            data-testid="button-edit-promo-code"
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            onClick={async () => {
                              await navigator.clipboard.writeText(myRefCode.code);
                              toast({ title: "Copied!", description: "Promo code copied to clipboard." });
                            }}
                            className="text-white/60 shrink-0"
                            data-testid="button-copy-promo-code"
                          >
                            <Copy className="h-4 w-4" />
                          </Button>
                        </div>
                        {(myRefCode as any).previousCodes?.length > 0 && (
                          <div className="text-xs text-white/30">
                            Previous codes (still active): {(myRefCode as any).previousCodes.join(", ")}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 text-sm text-white/30 italic">
                        <Loader2 className="h-4 w-4 animate-spin text-orange-400/60" />
                        Generating your code…
                      </div>
                    )}
                    </>
                    ) : (
                      <>
                        <h3 className="font-bold mb-2 text-lg flex items-center gap-2">
                          <Trophy className="h-5 w-5 text-orange-400" />
                          My Promo / Referral Code
                        </h3>
                        <p className="text-sm text-white/50 border border-white/10 bg-white/[0.03] rounded-md px-3 py-3">
                          This competition is not opted in for the additional Chronic Brands Network promotion.
                        </p>
                      </>
                    )}
                  </div>
                )}

                {approvedContests.length > 0 && (
                  <div className="rounded-md bg-white/[0.06] border border-white/12 p-4 h-full">
                    <h3 className="font-bold mb-3 text-lg flex items-center gap-2">
                      <Share2 className="h-5 w-5 text-orange-400" />
                      Vote Links — Share to Get Votes
                    </h3>
                    <p className="text-sm text-white/40 mb-1">Send these links to your fans, followers, and supporters. When someone clicks your link and <strong className="text-white/60">casts a free vote</strong> or <strong className="text-white/60">donates to support votes</strong>, it counts for you and your promo code gets credit. Post these on Instagram, TikTok, group chats — anywhere your fans are.</p>
                    <p className="text-xs text-orange-400/70 mb-3">→ Use this link to get votes. Use the Recruit button below to invite other competitors.</p>
                    <div className="space-y-2">
                      {approvedContests.map((contest: any) => {
                        const previewUrl = buildShareUrl(contest);
                        const isCopied = copiedShareId === contest.id.toString();
                        return (
                          <div key={`share-${contest.id}`} className="rounded-md bg-white/[0.06] border border-white/12 p-4" data-testid={`card-share-${contest.id}`}>
                            <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
                              <div>
                                <h4 className="font-medium">{contest.competitionTitle || "Competition"}</h4>
                                <p className="text-xs text-white/30">{contest.competitionCategory}</p>
                              </div>
                              <div className="flex items-center gap-2">
                                <Button
                                  onClick={() => handleCopyShareLink(contest)}
                                  data-testid={`button-copy-share-${contest.id}`}
                                  className={`border-0 text-white ${isCopied ? "bg-green-600" : "bg-gradient-to-r from-orange-500 to-amber-500"}`}
                                >
                                  {isCopied ? <Check className="h-4 w-4 mr-1.5" /> : <Copy className="h-4 w-4 mr-1.5" />}
                                  {isCopied ? "Copied!" : "Copy Link"}
                                </Button>
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  onClick={() => handleNativeShare(contest)}
                                  data-testid={`button-share-${contest.id}`}
                                  className="text-white/60"
                                >
                                  <ExternalLink className="h-4 w-4" />
                                </Button>
                              </div>
                            </div>
                            <div className="rounded bg-black/50 border border-white/5 px-3 py-2 text-xs text-white/50 break-all font-mono" data-testid={`text-share-url-${contest.id}`}>
                              {previewUrl}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
                </div>

                {appliedContests.length > 0 && (
                  <section className="rounded-md bg-white/[0.06] border border-orange-500/20 p-4 sm:p-5" data-testid="rules-of-engagement">
                    <div className="flex items-start gap-3 mb-4">
                      <div className="h-9 w-9 rounded-lg bg-orange-500/15 border border-orange-500/25 flex items-center justify-center shrink-0">
                        <Megaphone className="h-4 w-4 text-orange-400" />
                      </div>
                      <div>
                        <h3 className="font-bold text-lg">Rules of Engagement</h3>
                        <p className="text-sm text-white/45 mt-1">
                          These promotion commitments apply to each competition unless the host has opted out of the additional Chronic Brands Network promotion.
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-5">
                      <div className="rounded-md bg-black/25 border border-white/10 p-4">
                        <div className="flex items-center gap-2 text-orange-300 mb-2">
                          <Megaphone className="h-4 w-4" />
                          <span className="text-sm font-semibold">Promote your voting</span>
                        </div>
                        <p className="text-sm text-white/55 leading-relaxed">
                          Share your voting link at least <strong className="text-white">3 times per week</strong> with your fans, followers, and supporters.
                        </p>
                      </div>
                      <div className="rounded-md bg-black/25 border border-white/10 p-4">
                        <div className="flex items-center gap-2 text-orange-300 mb-2">
                          <Ticket className="h-4 w-4" />
                          <span className="text-sm font-semibold">Bring supporters to the live show</span>
                        </div>
                        <p className="text-sm text-white/55 leading-relaxed">
                          When enabled for your competition, help bring at least <strong className="text-white">4 paid ticket buyers</strong> to see you perform live.
                        </p>
                      </div>
                    </div>

                    {!demoMode && (
                      <div className="mb-5" data-testid="rules-oc-social-sharing">
                        <OCReferralBanner audience="artist" />
                      </div>
                    )}

                    <div className="space-y-3">
                      {appliedContests.map((contest: any) => {
                        const promotionEnabled = contest.chronicBrandsPromotionEnabled !== false;
                        const ticketCount = Math.min(contest.chronicBrandsTicketCount || 0, contest.chronicBrandsTicketGoal || 4);
                        const ticketGoal = contest.chronicBrandsTicketGoal || 4;
                        const ticketLink = promotionEnabled ? buildChronicBrandsPromotionUrl(contest) : null;
                        return (
                          <div key={`rules-${contest.id}`} className="rounded-md bg-black/30 border border-white/10 p-4" data-testid={`rules-contest-${contest.id}`}>
                            <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
                              <div>
                                <h4 className="font-semibold">{contest.competitionTitle || "Competition"}</h4>
                                <p className="text-xs text-white/35 mt-0.5">{contest.competitionCategory}</p>
                              </div>
                              {promotionEnabled && (
                                <div className="text-right">
                                  <p className="text-[10px] uppercase tracking-wider text-white/35">Paid tickets</p>
                                  <p className="text-lg font-bold tabular-nums text-orange-300" data-testid={`ticket-progress-${contest.id}`}>
                                    {ticketCount} <span className="text-white/35">/ {ticketGoal}</span>
                                  </p>
                                </div>
                              )}
                            </div>

                            {promotionEnabled ? (
                              <div className="space-y-3">
                                <p className="text-sm text-white/55">
                                  Create and share your Chronic Brands promo link so supporters can use your code at checkout. Completed purchases are reported back to The Quest.
                                </p>
                                <div className="flex flex-wrap items-center gap-2">
                                  {myRefCode?.code ? (
                                    <div className="rounded bg-black/50 border border-white/10 px-3 py-2 font-mono text-orange-300 tracking-widest text-sm" data-testid={`rules-promo-code-${contest.id}`}>
                                      {myRefCode.code}
                                    </div>
                                  ) : (
                                    <div className="flex items-center gap-1.5 text-xs text-white/30 italic">
                                      <Loader2 className="h-3 w-3 animate-spin text-orange-400/50" />
                                      Generating…
                                    </div>
                                  )}
                                  {myRefCode?.code && (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={async () => {
                                        await navigator.clipboard.writeText(myRefCode.code);
                                        toast({ title: "Copied!", description: "Promo code copied to clipboard." });
                                      }}
                                      className="border-white/15 text-white/70"
                                      data-testid={`button-copy-rules-code-${contest.id}`}
                                    >
                                      <Copy className="h-3.5 w-3.5 mr-1.5" /> Copy Code
                                    </Button>
                                  )}
                                  {ticketLink && (
                                    <a
                                      href={ticketLink}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center rounded-md border border-orange-500/40 px-3 py-2 text-xs font-semibold text-orange-300 hover:bg-orange-500/10 transition-colors"
                                      data-testid={`link-chronic-brands-promotion-${contest.id}`}
                                    >
                                      <Ticket className="h-3.5 w-3.5 mr-1.5" /> Open Ticket Link
                                    </a>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <p className="text-sm text-white/50 border border-white/10 bg-white/[0.03] rounded-md px-3 py-3" data-testid={`text-promotion-opt-out-${contest.id}`}>
                                This competition is not opted in for the additional Chronic Brands Network promotion.
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {myContests && myContests.length > 0 && (
                  <div>
                    <h3 className="font-bold mb-1 text-lg">My Competitions</h3>
                    <p className="text-sm text-white/40 mb-3">The <strong className="text-white/60">Recruit</strong> button copies a special link for inviting <em>other people to compete</em> — not to vote. When they open that link, the nomination form opens with this competition pre-selected and <strong className="text-white/60">your promo code already applied</strong>. Every nomination submitted through your recruit link is tracked to you and reported to CB Publishing &amp; Chronic Brands USA.</p>
                    <div className="space-y-2">
                      {myContests.map((contest: any) => (
                        <div key={contest.id} className="rounded-md bg-white/[0.06] border border-white/12 p-4 flex flex-wrap items-center justify-between gap-3" data-testid={`card-my-contest-${contest.id}`}>
                          <div>
                            <h4 className="font-medium">{contest.competitionTitle || "Competition"}</h4>
                            <p className="text-xs text-white/30">Applied {new Date(contest.appliedAt).toLocaleDateString()}</p>
                            {contest.applicationStatus === "approved" && contest.chronicBrandsPromotionEnabled !== false && myRefCode?.code && (
                              <p className="text-[10px] text-orange-300/70 mt-1 font-mono">
                                Promo code: {myRefCode.code}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            {contest.applicationStatus === "approved" && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleCopyRecruitLink(contest)}
                                data-testid={`button-quick-share-${contest.id}`}
                                className="text-orange-400 text-xs"
                                title="Copies a link to the nomination form — competition pre-selected, your promo code auto-applied"
                              >
                                <Copy className="h-3.5 w-3.5 mr-1" />
                                {copiedShareId === `recruit-${contest.id}` ? "Copied!" : "Recruit"}
                              </Button>
                            )}
                            <Badge className={`border-0 ${contest.applicationStatus === "approved" ? "bg-green-500/20 text-green-400" : contest.applicationStatus === "rejected" ? "bg-red-500/20 text-red-400" : "bg-yellow-500/20 text-yellow-400"}`} data-testid={`badge-app-status-${contest.id}`}>
                              {contest.applicationStatus}
                            </Badge>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => { setLeaveTarget({ contestantId: contest.id, title: contest.competitionTitle || "Competition" }); setLeaveConfirmText(""); }}
                              data-testid={`button-leave-${contest.id}`}
                              className="text-red-400 hover:text-red-300 hover:bg-red-500/10 text-xs"
                            >
                              Leave
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <h3 className="font-bold mb-3 text-lg">Available Competitions</h3>
                  {activeCompetitions.length > 0 ? (
                    <div className="space-y-2">
                      {activeCompetitions.map((comp) => (
                        <div key={comp.id} className="rounded-md bg-white/[0.06] border border-white/12 p-4 flex flex-wrap items-center justify-between gap-3" data-testid={`card-available-comp-${comp.id}`}>
                          <div>
                            <h4 className="font-medium">{comp.title}</h4>
                            <p className="text-xs text-white/30">{comp.category}</p>
                          </div>
                          {appliedIds.has(comp.id) ? (
                            <div className="flex items-center gap-2">
                              <Badge className="bg-orange-500/20 text-orange-400 border-0">Applied</Badge>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  const entry = myContests?.find((c: any) => c.competitionId === comp.id);
                                  if (entry) { setLeaveTarget({ contestantId: entry.id, title: comp.title }); setLeaveConfirmText(""); }
                                }}
                                data-testid={`button-leave-available-${comp.id}`}
                                className="text-red-400 hover:text-red-300 hover:bg-red-500/10 text-xs"
                              >
                                Leave
                              </Button>
                            </div>
                          ) : hasActiveEntry ? (
                            <Badge className="bg-white/10 text-white/30 border-0">Already in a competition</Badge>
                          ) : (
                            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-end">
                              {comp.contestantDivisions && comp.contestantDivisions.length > 0 && (
                                <div className="w-full sm:w-52">
                                  <Label htmlFor={`apply-division-${comp.id}`} className="mb-1 block text-xs text-white/55">
                                    Contestant division
                                  </Label>
                                  <Select
                                    value={selectedDivisionByCompetition[comp.id] || ""}
                                    onValueChange={(value) => setSelectedDivisionByCompetition((current) => ({
                                      ...current,
                                      [comp.id]: value,
                                    }))}
                                  >
                                    <SelectTrigger id={`apply-division-${comp.id}`} className="min-h-11 border-white/20 bg-black/30 text-white">
                                      <SelectValue placeholder="Choose a division" />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {comp.contestantDivisions.map((division) => (
                                        <SelectItem key={division} value={division}>{division}</SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                </div>
                              )}
                              <Button
                                onClick={() => applyMutation.mutate({
                                  competitionId: comp.id,
                                  contestantDivision: selectedDivisionByCompetition[comp.id],
                                })}
                                disabled={applyMutation.isPending || Boolean(comp.contestantDivisions?.length && !selectedDivisionByCompetition[comp.id])}
                                data-testid={`button-apply-${comp.id}`}
                                className="min-h-11 bg-gradient-to-r from-orange-500 to-amber-500 border-0 text-white"
                              >
                                Apply
                              </Button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-md bg-white/[0.06] border border-white/12 p-6 text-center">
                      <Trophy className="h-8 w-8 text-white/10 mx-auto mb-2" />
                      <p className="text-sm text-white/30">No active competitions right now.</p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </TabsContent>
            </Tabs>
          </div>
        </div>
      </div>

      {/* Leave Competition confirmation dialog */}
      <Dialog open={!!leaveTarget} onOpenChange={(open) => { if (!open) { setLeaveTarget(null); setLeaveConfirmText(""); } }}>
        <DialogContent className="bg-[#111] border border-white/10 text-white max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-400">
              <AlertTriangle className="h-5 w-5" />
              Leave Competition
            </DialogTitle>
            <DialogDescription className="text-white/60 pt-1">
              You are about to leave <span className="text-white font-medium">{leaveTarget?.title}</span>.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="rounded-md bg-red-500/10 border border-red-500/20 p-3 space-y-1">
              <p className="text-sm text-red-300 font-medium">Warning — this action will:</p>
              <ul className="text-sm text-red-300/80 list-disc list-inside space-y-1">
                <li>Remove all your votes from this competition</li>
                <li>Clear your ranking and leaderboard status</li>
                <li>Require re-applying if you want to re-enter</li>
              </ul>
            </div>
            <div className="space-y-2">
              <p className="text-sm text-white/50">Type <span className="font-mono text-white">Leave Competition</span> to confirm:</p>
              <Input
                value={leaveConfirmText}
                onChange={(e) => setLeaveConfirmText(e.target.value)}
                placeholder="Leave Competition"
                className="bg-white/5 border-white/10 text-white placeholder:text-white/20"
                data-testid="input-leave-confirm"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => { setLeaveTarget(null); setLeaveConfirmText(""); }} className="text-white/50">
              Cancel
            </Button>
            <Button
              onClick={() => leaveTarget && leaveMutation.mutate(leaveTarget.contestantId)}
              disabled={leaveConfirmText !== "Leave Competition" || leaveMutation.isPending}
              className="bg-red-600 hover:bg-red-700 text-white border-0 disabled:opacity-40"
              data-testid="button-confirm-leave"
            >
              {leaveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Leave Competition"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
