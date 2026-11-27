"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import {
  Send,
  Sparkles,
  Mail,
  Check,
  Share2,
  ArrowRight,
  RotateCcw,
  MessageSquare,
  Download,
  Copy,
  ShieldCheck,
  MapPin,
} from "lucide-react";
import type {
  UserNote,
  AnalyzeResponse,
  FollowUpQuestion,
  ConversationTurn,
} from "@/data/demos";

type Step = "input" | "processing" | "conversation" | "note" | "email" | "share";

interface ChatMessage {
  role: "user" | "assistant";
  text: string;
}

export default function DemoTransformation() {
  const [step, setStep] = useState<Step>("input");
  const [userInput, setUserInput] = useState("");
  const [note, setNote] = useState<UserNote | null>(null);
  const [email, setEmail] = useState("");
  const [emailSubmitted, setEmailSubmitted] = useState(false);
  const [cardImageUrl, setCardImageUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const watermarkImgRef = useRef<HTMLImageElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const chatContainerRef = useRef<HTMLDivElement>(null);
  const [fetchingLocation, setFetchingLocation] = useState(false);

  // Conversation state
  const [conversationHistory, setConversationHistory] = useState<
    ConversationTurn[]
  >([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [currentQuestion, setCurrentQuestion] =
    useState<FollowUpQuestion | null>(null);
  const [followUpText, setFollowUpText] = useState("");
  const [selectedOption, setSelectedOption] = useState<string | null>(null);

  // Scroll chat container to bottom (not the page)
  useEffect(() => {
    if (chatContainerRef.current) {
      chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
    }
  }, [chatMessages, currentQuestion]);

  // Preload the watermark image
  useEffect(() => {
    const img = new Image();
    img.src = "/Powered by Jotto.png";
    img.onload = () => {
      watermarkImgRef.current = img;
    };
  }, []);

  // Core send function — handles both initial submit and follow-up answers
  const handleSend = async (message: string, history: ConversationTurn[]) => {
    setStep("processing");

    // Add user message to chat display
    setChatMessages((prev) => [...prev, { role: "user", text: message }]);

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          input: message,
          conversationHistory: history,
        }),
      });
      if (!res.ok) throw new Error("API error");

      const data: AnalyzeResponse = await res.json();

      // Update conversation history for next turn
      const newHistory: ConversationTurn[] = [
        ...history,
        { role: "user", text: message },
        { role: "assistant", text: JSON.stringify(data) },
      ];
      setConversationHistory(newHistory);

      if (data.status === "follow_up") {
        // Show the AI's question in chat
        setChatMessages((prev) => [
          ...prev,
          { role: "assistant", text: data.message },
        ]);
        setCurrentQuestion(data);
        setFollowUpText("");
        setSelectedOption(null);
        setStep("conversation");
      } else {
        // Final report
        setChatMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            text: "I have enough information to generate your report.",
          },
        ]);
        setNote(data);
        setCurrentQuestion(null);
        setStep("note");
      }
    } catch {
      setNote({
        type: "complaint",
        summary:
          "We received your feedback but encountered an issue processing it. Please try again.",
        points: {
          label: "Key Issues",
          items: ["Unable to process your submission at this time"],
        },
        tone: "N/A",
        destination: "System — please retry",
      });
      setStep("note");
    }
  };

  const handleSubmit = () => {
    if (!userInput.trim()) return;
    // Start fresh conversation
    setChatMessages([]);
    setConversationHistory([]);
    handleSend(userInput, []);
  };

  const handleFollowUpSubmit = (answer: string) => {
    if (!answer.trim()) return;
    setCurrentQuestion(null);
    handleSend(answer, conversationHistory);
  };

  const handlePermissionResponse = async (granted: boolean) => {
    if (!currentQuestion || currentQuestion.input.kind !== "permission_request")
      return;
    const field = currentQuestion.input.sensitive_field;
    const searchCategory =
      currentQuestion.input.kind === "permission_request"
        ? currentQuestion.input.search_category
        : undefined;

    if (!granted) {
      setCurrentQuestion(null);
      handleSend(`I'd rather not share my ${field}.`, conversationHistory);
      return;
    }

    // If the field is location-related, use browser geolocation
    const isLocationField = /location|city|area|address|region/i.test(field);
    if (isLocationField && "geolocation" in navigator) {
      setFetchingLocation(true);
      try {
        const position = await new Promise<GeolocationPosition>(
          (resolve, reject) =>
            navigator.geolocation.getCurrentPosition(resolve, reject, {
              timeout: 10000,
            })
        );
        const { latitude, longitude } = position.coords;

        // Reverse geocode for city name
        const geoRes = await fetch(
          `https://nominatim.openstreetmap.org/reverse?lat=${latitude}&lon=${longitude}&format=json`
        );
        const geoData = await geoRes.json();
        const city =
          geoData.address?.city ||
          geoData.address?.town ||
          geoData.address?.village ||
          "";
        const state = geoData.address?.state || "";
        const locationStr = [city, state].filter(Boolean).join(", ");

        // Search for nearby places if we have a category
        let nearbyText = "";
        if (searchCategory) {
          try {
            const nearbyRes = await fetch(
              `/api/nearby?lat=${latitude}&lon=${longitude}&category=${encodeURIComponent(searchCategory)}`
            );
            if (nearbyRes.ok) {
              const nearbyData = await nearbyRes.json();
              interface NearbyPlace {
                name: string;
                address?: string;
                distance?: string;
                cuisine?: string;
              }
              if (nearbyData.places && nearbyData.places.length > 0) {
                const placeList = nearbyData.places
                  .map((p: NearbyPlace, i: number) => {
                    const parts = [`${i + 1}. ${p.name}`];
                    if (p.address) parts.push(`(${p.address})`);
                    if (p.distance) parts.push(`— ${p.distance}`);
                    return parts.join(" ");
                  })
                  .join("\n");
                nearbyText = `\n\nHere are nearby ${searchCategory}s found near me:\n${placeList}`;
              }
            }
          } catch {
            // Silently fail — we still have the location
          }
        }

        setFetchingLocation(false);
        setCurrentQuestion(null);
        handleSend(
          `My location is ${locationStr}.${nearbyText}`,
          conversationHistory
        );
      } catch {
        setFetchingLocation(false);
        setCurrentQuestion(null);
        handleSend(
          `Yes, you may ask for my ${field}. (I wasn't able to share it automatically.)`,
          conversationHistory
        );
      }
    } else {
      setCurrentQuestion(null);
      handleSend(`Yes, you may ask for my ${field}.`, conversationHistory);
    }
  };

  const handleEmailSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setEmailSubmitted(true);
    setTimeout(() => {
      setStep("share");
    }, 800);
  };

  const handleReset = () => {
    setStep("input");
    setUserInput("");
    setNote(null);
    setEmail("");
    setEmailSubmitted(false);
    setCardImageUrl(null);
    setCopied(false);
    setConversationHistory([]);
    setChatMessages([]);
    setCurrentQuestion(null);
    setFollowUpText("");
    setSelectedOption(null);
  };

  // Generate the share card image on canvas
  const generateCardImage = useCallback(() => {
    if (!note || !canvasRef.current) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const W = 1200;
    const H = 630;
    const dpr = 2;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width = W + "px";
    canvas.style.height = H + "px";
    ctx.scale(dpr, dpr);

    // Background - Jotto navy
    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, "#0D2238");
    bgGrad.addColorStop(0.5, "#112F4D");
    bgGrad.addColorStop(1, "#0D2238");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle gradient orb top-left
    const orbGrad = ctx.createRadialGradient(100, 80, 0, 100, 80, 300);
    orbGrad.addColorStop(0, "rgba(0, 229, 255, 0.08)");
    orbGrad.addColorStop(1, "rgba(0, 229, 255, 0)");
    ctx.fillStyle = orbGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle gradient orb bottom-right
    const orbGrad2 = ctx.createRadialGradient(
      W - 150,
      H - 100,
      0,
      W - 150,
      H - 100,
      350
    );
    orbGrad2.addColorStop(0, "rgba(23, 93, 131, 0.12)");
    orbGrad2.addColorStop(1, "rgba(23, 93, 131, 0)");
    ctx.fillStyle = orbGrad2;
    ctx.fillRect(0, 0, W, H);

    // Card area
    const cardX = 60;
    const cardY = 50;
    const cardW = W - 120;
    const cardH = H - 100;
    const radius = 24;

    // Card background
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, radius);
    ctx.fillStyle = "rgba(13, 34, 56, 0.8)";
    ctx.fill();
    ctx.strokeStyle = "rgba(23, 93, 131, 0.4)";
    ctx.lineWidth = 1;
    ctx.stroke();

    const px = cardX + 48;
    let py = cardY + 56;

    // Type badge
    const isComplaint = note.type === "complaint";
    const badgeText = isComplaint ? "COMPLAINT" : "COMPLIMENT";
    const badgeBg = isComplaint
      ? "rgba(239, 68, 68, 0.15)"
      : "rgba(16, 185, 129, 0.15)";
    const badgeBorder = isComplaint
      ? "rgba(239, 68, 68, 0.3)"
      : "rgba(16, 185, 129, 0.3)";
    const badgeColor = isComplaint ? "#fca5a5" : "#6ee7b7";

    ctx.font = "bold 13px 'Segoe UI', system-ui, sans-serif";
    const badgeWidth = ctx.measureText(badgeText).width + 24;
    ctx.beginPath();
    ctx.roundRect(px, py - 4, badgeWidth, 28, 8);
    ctx.fillStyle = badgeBg;
    ctx.fill();
    ctx.strokeStyle = badgeBorder;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = badgeColor;
    ctx.fillText(badgeText, px + 12, py + 14);

    // Title
    py += 56;
    ctx.font = "bold 28px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText("Jotto Report Summary", px, py);

    // Divider
    py += 20;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + cardW - 96, py);
    ctx.strokeStyle = "rgba(23, 93, 131, 0.3)";
    ctx.lineWidth = 1;
    ctx.stroke();

    // Summary
    py += 32;
    ctx.font = "400 16px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = "rgba(255, 255, 255, 0.7)";
    const summaryLines = wrapText(ctx, note.summary, cardW - 120);
    for (const line of summaryLines) {
      ctx.fillText(line, px, py);
      py += 24;
    }

    // Key Issues / Highlights
    py += 16;
    ctx.font = "600 15px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = "#00E5FF";
    ctx.fillText(note.points.label, px, py);

    py += 24;
    ctx.font = "400 14px 'Segoe UI', system-ui, sans-serif";
    const maxItems = Math.min(note.points.items.length, 4);
    for (let i = 0; i < maxItems; i++) {
      ctx.fillStyle = "rgba(0, 229, 255, 0.7)";
      ctx.fillText("\u2192", px, py);
      ctx.fillStyle = "rgba(255, 255, 255, 0.7)";
      const itemLines = wrapText(ctx, note.points.items[i], cardW - 160);
      for (const line of itemLines) {
        ctx.fillText(line, px + 20, py);
        py += 22;
      }
      py += 4;
    }

    // Tone
    py += 8;
    ctx.font = "600 13px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = "#00E5FF";
    ctx.fillText("Tone", px, py);
    ctx.font = "400 13px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = "rgba(255, 200, 100, 0.8)";
    ctx.fillText(note.tone, px + 50, py);

    // Route to
    py += 24;
    ctx.font = "600 13px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = "#00E5FF";
    ctx.fillText("Route to", px, py);
    ctx.font = "400 13px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = "rgba(110, 231, 183, 0.8)";
    ctx.fillText(note.destination, px + 70, py);

    // Watermark image
    if (watermarkImgRef.current) {
      const wImg = watermarkImgRef.current;
      const wHeight = 28;
      const wWidth = (wImg.width / wImg.height) * wHeight;
      const wX = cardX + cardW - wWidth - 40;
      const wY = cardY + cardH - wHeight - 24;
      ctx.globalAlpha = 0.5;
      ctx.drawImage(wImg, wX, wY, wWidth, wHeight);
      ctx.globalAlpha = 1;
    }

    // Convert to data URL
    const url = canvas.toDataURL("image/png");
    setCardImageUrl(url);
  }, [note]);

  // Generate card image when reaching share step
  useEffect(() => {
    if (step === "share" && note) {
      setTimeout(generateCardImage, 100);
    }
  }, [step, note, generateCardImage]);

  const handleDownload = () => {
    if (!cardImageUrl) return;
    const link = document.createElement("a");
    link.download = "jotto-report.png";
    link.href = cardImageUrl;
    link.click();
  };

  const handleCopyImage = async () => {
    if (!canvasRef.current) return;
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvasRef.current!.toBlob(resolve, "image/png")
      );
      if (blob) {
        await navigator.clipboard.write([
          new ClipboardItem({ "image/png": blob }),
        ]);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const shareText = note
    ? `I just submitted ${
        note.type === "complaint" ? "a complaint" : "a compliment"
      } through Jotto and it turned my feedback into a professional report in seconds!\n\n${note.summary}\n\n${note.points.label}: ${note.points.items.join(", ")}\n\nPowered by Jotto`
    : "";

  const shareUrl = "https://jotto.app";

  const socialLinks = [
    {
      name: "X (Twitter)",
      icon: (
        <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      ),
      getUrl: (text: string, url: string) =>
        `https://x.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`,
      color: "hover:bg-[#175D83]/40",
    },
    {
      name: "Facebook",
      icon: (
        <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current">
          <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
        </svg>
      ),
      getUrl: (text: string, url: string) =>
        `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}&quote=${encodeURIComponent(text)}`,
      color: "hover:bg-[#175D83]/40",
    },
    {
      name: "LinkedIn",
      icon: (
        <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current">
          <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
        </svg>
      ),
      getUrl: (text: string, url: string) =>
        `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}&summary=${encodeURIComponent(text)}`,
      color: "hover:bg-[#175D83]/40",
    },
    {
      name: "WhatsApp",
      icon: (
        <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current">
          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
        </svg>
      ),
      getUrl: (text: string) =>
        `https://wa.me/?text=${encodeURIComponent(text + "\n" + shareUrl)}`,
      color: "hover:bg-[#175D83]/40",
    },
    {
      name: "Telegram",
      icon: (
        <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current">
          <path d="M11.944 0A12 12 0 000 12a12 12 0 0012 12 12 12 0 0012-12A12 12 0 0012 0a12 12 0 00-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 01.171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.479.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
        </svg>
      ),
      getUrl: (text: string, url: string) =>
        `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`,
      color: "hover:bg-[#175D83]/40",
    },
    {
      name: "Reddit",
      icon: (
        <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current">
          <path d="M12 0A12 12 0 000 12a12 12 0 0012 12 12 12 0 0012-12A12 12 0 0012 0zm5.01 4.744c.688 0 1.25.561 1.25 1.249a1.25 1.25 0 01-2.498.056l-2.597-.547-.8 3.747c1.824.07 3.48.632 4.674 1.488.308-.309.73-.491 1.207-.491.968 0 1.754.786 1.754 1.754 0 .716-.435 1.333-1.01 1.614a3.111 3.111 0 01.042.52c0 2.694-3.13 4.87-7.004 4.87-3.874 0-7.004-2.176-7.004-4.87 0-.183.015-.366.043-.534A1.748 1.748 0 014.028 12c0-.968.786-1.754 1.754-1.754.463 0 .898.196 1.207.49 1.207-.883 2.878-1.43 4.744-1.487l.885-4.182a.342.342 0 01.14-.197.35.35 0 01.238-.042l2.906.617a1.214 1.214 0 011.108-.701zM9.25 12C8.561 12 8 12.562 8 13.25c0 .687.561 1.248 1.25 1.248.687 0 1.248-.561 1.248-1.249 0-.688-.561-1.249-1.249-1.249zm5.5 0c-.687 0-1.248.561-1.248 1.25 0 .687.561 1.248 1.249 1.248.688 0 1.249-.561 1.249-1.249 0-.687-.562-1.249-1.25-1.249zm-5.466 3.99a.327.327 0 00-.231.094.33.33 0 000 .463c.842.842 2.484.913 2.961.913.477 0 2.105-.056 2.961-.913a.361.361 0 00.029-.463.33.33 0 00-.464 0c-.547.533-1.684.73-2.512.73-.828 0-1.979-.196-2.512-.73a.326.326 0 00-.232-.095z" />
        </svg>
      ),
      getUrl: (text: string, url: string) =>
        `https://reddit.com/submit?url=${encodeURIComponent(url)}&title=${encodeURIComponent(text.split("\n")[0])}`,
      color: "hover:bg-[#175D83]/40",
    },
  ];

  // Determine progress bar state
  const getProgressIndex = () => {
    if (step === "input" || step === "processing" || step === "conversation")
      return 0;
    if (step === "note") return 1;
    if (step === "email") return 2;
    if (step === "share") return 3;
    return 0;
  };

  return (
    <section id="demo" className="pt-28 pb-24 relative">
      <div className="absolute bottom-0 right-0 w-[600px] h-[600px] rounded-full bg-[#175D83]/10 blur-[120px] pointer-events-none" />
      <div className="absolute top-[-10%] left-[-5%] w-[400px] h-[400px] rounded-full bg-[#00E5FF]/5 blur-[100px] pointer-events-none" />

      {/* Hidden canvas for generating share card */}
      <canvas ref={canvasRef} className="hidden" />

      <div className="max-w-4xl mx-auto px-6">
        {/* Header */}
        <div className="text-center mb-12">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#00E5FF]/10 border border-[#00E5FF]/20 text-[#00E5FF] text-xs font-medium mb-6">
            <Sparkles className="w-3.5 h-3.5" />
            Interactive Demo
          </div>
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight mb-4 text-white">
            Try <span className="gradient-text">Jotto</span> Now
          </h1>
          <p className="text-white/60 max-w-xl mx-auto">
            Type a complaint or compliment below and see how Jotto processes your
            feedback into an actionable report.
          </p>
        </div>

        {/* Progress indicators */}
        <div className="flex items-center justify-center gap-2 mb-10">
          {(["input", "note", "email", "share"] as const).map((s, i) => {
            const labels = ["Write", "Review", "Email", "Share"];
            const currentIndex = getProgressIndex();
            const isActive = i <= currentIndex;
            return (
              <div key={s} className="flex items-center gap-2">
                <div className="flex flex-col items-center gap-1">
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold transition-all ${
                      isActive
                        ? "bg-[#00E5FF]/20 text-[#00E5FF] border border-[#00E5FF]/40"
                        : "bg-[#175D83]/20 text-white/30 border border-[#175D83]/30"
                    }`}
                  >
                    {i < currentIndex ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      i + 1
                    )}
                  </div>
                  <span
                    className={`text-[10px] font-medium ${
                      isActive ? "text-white/80" : "text-white/30"
                    }`}
                  >
                    {labels[i]}
                  </span>
                </div>
                {i < 3 && (
                  <div
                    className={`w-12 h-px mb-4 transition-all ${
                      i < currentIndex ? "bg-[#00E5FF]/40" : "bg-[#175D83]/30"
                    }`}
                  />
                )}
              </div>
            );
          })}
        </div>

        {/* Step 1: Input */}
        {step === "input" && (
          <div className="glass-card p-8 glow-purple animate-fade-in-up">
            <div className="flex items-center gap-2 mb-4">
              <MessageSquare className="w-4 h-4 text-[#00E5FF]" />
              <span className="text-sm font-medium text-white/80">
                What&apos;s on your mind?
              </span>
            </div>
            <textarea
              value={userInput}
              onChange={(e) => setUserInput(e.target.value)}
              placeholder="Type your complaint or compliment here... Be as detailed or as brief as you'd like."
              className="w-full h-40 bg-[#0D2238]/50 border border-[#175D83]/30 rounded-xl p-4 text-white placeholder-white/30 text-[15px] leading-relaxed resize-none focus:outline-none focus:border-[#00E5FF]/40 focus:ring-1 focus:ring-[#00E5FF]/20 transition-all"
            />
            <div className="flex items-center justify-between mt-4">
              <span className="text-xs text-white/30">
                {userInput.trim().split(/\s+/).filter(Boolean).length} words
              </span>
              <button
                onClick={handleSubmit}
                disabled={!userInput.trim()}
                className={`inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-medium transition-all ${
                  !userInput.trim()
                    ? "bg-[#175D83]/20 text-white/30 cursor-not-allowed"
                    : "bg-[#00E5FF] text-[#112F4D] hover:bg-[#00E5FF]/80 animate-pulse-glow"
                }`}
              >
                <Send className="w-4 h-4" />
                Submit to Jotto
              </button>
            </div>
          </div>
        )}

        {/* Conversation / Processing step */}
        {(step === "processing" || step === "conversation") && (
          <div className="animate-fade-in-up">
            <div className="glass-card p-6 glow-blue">
              {/* Chat history */}
              <div ref={chatContainerRef} className="space-y-4 max-h-[400px] overflow-y-auto mb-4 pr-2">
                {chatMessages.map((msg, i) => (
                  <div
                    key={i}
                    className={`flex ${
                      msg.role === "user" ? "justify-end" : "justify-start"
                    }`}
                  >
                    <div
                      className={`max-w-[80%] rounded-2xl px-4 py-3 text-sm ${
                        msg.role === "user"
                          ? "bg-[#00E5FF]/15 text-white/90 border border-[#00E5FF]/20"
                          : "bg-[#0D2238]/70 text-white/80 border border-[#175D83]/30"
                      }`}
                    >
                      {msg.role === "assistant" && (
                        <Sparkles className="w-3.5 h-3.5 text-[#00E5FF] inline mr-2 -mt-0.5" />
                      )}
                      {msg.text}
                    </div>
                  </div>
                ))}

                {/* Typing indicator during processing */}
                {step === "processing" && (
                  <div className="flex justify-start">
                    <div className="bg-[#0D2238]/70 border border-[#175D83]/30 rounded-2xl px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <div className="w-2 h-2 rounded-full bg-[#00E5FF]/60 animate-bounce [animation-delay:0ms]" />
                        <div className="w-2 h-2 rounded-full bg-[#00E5FF]/60 animate-bounce [animation-delay:150ms]" />
                        <div className="w-2 h-2 rounded-full bg-[#00E5FF]/60 animate-bounce [animation-delay:300ms]" />
                      </div>
                    </div>
                  </div>
                )}

                <div ref={chatEndRef} />
              </div>

              {/* Dynamic input area for follow-up questions */}
              {step === "conversation" && currentQuestion && (
                <div className="border-t border-[#175D83]/30 pt-4 animate-fade-in-up">
                  {/* Multiple choice */}
                  {currentQuestion.input.kind === "multiple_choice" && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap gap-2">
                        {currentQuestion.input.options.map((option) => (
                          <button
                            key={option}
                            onClick={() => setSelectedOption(option)}
                            className={`px-4 py-2.5 rounded-xl text-sm font-medium transition-all border ${
                              selectedOption === option
                                ? "bg-[#00E5FF]/20 text-[#00E5FF] border-[#00E5FF]/40"
                                : "bg-[#0D2238]/50 text-white/70 border-[#175D83]/30 hover:border-[#00E5FF]/30 hover:text-white"
                            }`}
                          >
                            {option}
                          </button>
                        ))}
                      </div>
                      <button
                        onClick={() =>
                          selectedOption &&
                          handleFollowUpSubmit(selectedOption)
                        }
                        disabled={!selectedOption}
                        className={`inline-flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-medium transition-all ${
                          !selectedOption
                            ? "bg-[#175D83]/20 text-white/30 cursor-not-allowed"
                            : "bg-[#00E5FF] text-[#112F4D] hover:bg-[#00E5FF]/80"
                        }`}
                      >
                        <Send className="w-3.5 h-3.5" />
                        Continue
                      </button>
                    </div>
                  )}

                  {/* Text input */}
                  {currentQuestion.input.kind === "text" && (
                    <div className="flex gap-3">
                      <input
                        type="text"
                        value={followUpText}
                        onChange={(e) => setFollowUpText(e.target.value)}
                        onKeyDown={(e) =>
                          e.key === "Enter" &&
                          followUpText.trim() &&
                          handleFollowUpSubmit(followUpText)
                        }
                        placeholder={
                          currentQuestion.input.placeholder || "Type your answer..."
                        }
                        className="flex-1 bg-[#0D2238]/50 border border-[#175D83]/30 rounded-xl px-4 py-2.5 text-white placeholder-white/30 text-sm focus:outline-none focus:border-[#00E5FF]/40 focus:ring-1 focus:ring-[#00E5FF]/20 transition-all"
                        autoFocus
                      />
                      <button
                        onClick={() => handleFollowUpSubmit(followUpText)}
                        disabled={!followUpText.trim()}
                        className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                          !followUpText.trim()
                            ? "bg-[#175D83]/20 text-white/30 cursor-not-allowed"
                            : "bg-[#00E5FF] text-[#112F4D] hover:bg-[#00E5FF]/80"
                        }`}
                      >
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {/* Permission request */}
                  {currentQuestion.input.kind === "permission_request" && (
                    <div className="space-y-3">
                      <div className="flex items-start gap-3 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20">
                        <MapPin className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <div className="text-sm">
                          <span className="text-amber-300 font-medium">
                            Jotto would like access to your{" "}
                            {currentQuestion.input.sensitive_field}
                          </span>
                          <p className="text-white/50 mt-1">
                            {currentQuestion.input.reason}
                          </p>
                        </div>
                      </div>
                      {fetchingLocation ? (
                        <div className="flex items-center gap-2 text-sm text-[#00E5FF]">
                          <div className="w-4 h-4 border-2 border-[#00E5FF]/30 border-t-[#00E5FF] rounded-full animate-spin" />
                          Getting your location...
                        </div>
                      ) : (
                        <div className="flex gap-3">
                          <button
                            onClick={() => handlePermissionResponse(true)}
                            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium bg-[#00E5FF] text-[#112F4D] hover:bg-[#00E5FF]/80 transition-all"
                          >
                            <ShieldCheck className="w-4 h-4" />
                            Allow
                          </button>
                          <button
                            onClick={() => handlePermissionResponse(false)}
                            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium bg-[#175D83]/20 text-white/60 border border-[#175D83]/30 hover:text-white hover:border-[#175D83]/50 transition-all"
                          >
                            Skip
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Start over during conversation */}
            {step === "conversation" && (
              <div className="flex justify-center mt-4">
                <button
                  onClick={handleReset}
                  className="inline-flex items-center gap-2 text-sm text-white/40 hover:text-[#00E5FF] transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Start over
                </button>
              </div>
            )}
          </div>
        )}

        {/* Step 2: Generated Report */}
        {step === "note" && note && (
          <div className="animate-fade-in-up">
            <div className="glass-card p-8 glow-blue">
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#00E5FF]" />
                  <span className="text-sm font-medium text-white/80">
                    Your Jotto Report Summary
                  </span>
                </div>
                <span
                  className={`text-xs px-2.5 py-1 rounded-full font-medium ${
                    note.type === "complaint"
                      ? "bg-red-500/15 text-red-300 border border-red-500/20"
                      : "bg-emerald-500/15 text-emerald-300 border border-emerald-500/20"
                  }`}
                >
                  {note.type === "complaint" ? "Complaint" : "Compliment"}
                </span>
              </div>

              <div className="space-y-3 text-sm">
                <div className="flex gap-3">
                  <span className="text-[#00E5FF] font-medium shrink-0 w-24">
                    Type
                  </span>
                  <span
                    className={
                      note.type === "complaint"
                        ? "text-red-300"
                        : "text-emerald-300"
                    }
                  >
                    {note.type === "complaint" ? "Complaint" : "Compliment"}
                  </span>
                </div>
                <div className="w-full h-px bg-[#175D83]/20" />
                <div className="flex gap-3">
                  <span className="text-[#00E5FF] font-medium shrink-0 w-24">
                    Summary
                  </span>
                  <span className="text-white/80">{note.summary}</span>
                </div>
                <div className="w-full h-px bg-[#175D83]/20" />
                <div>
                  <span className="text-[#00E5FF] font-medium">
                    {note.points.label}
                  </span>
                  <ul className="mt-2 space-y-1.5 ml-1">
                    {note.points.items.map((item, i) => (
                      <li
                        key={i}
                        className="flex items-start gap-2 text-white/80"
                      >
                        <span className="text-[#00E5FF]/70 mt-0.5 shrink-0">
                          &rarr;
                        </span>
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="w-full h-px bg-[#175D83]/20" />
                <div className="flex gap-3">
                  <span className="text-[#00E5FF] font-medium shrink-0 w-24">
                    Tone
                  </span>
                  <span className="text-amber-300/80">{note.tone}</span>
                </div>
                <div className="w-full h-px bg-[#175D83]/20" />
                <div className="flex gap-3">
                  <span className="text-[#00E5FF] font-medium shrink-0 w-24">
                    Route to
                  </span>
                  <span className="text-emerald-300/80">
                    {note.destination}
                  </span>
                </div>
              </div>

              {/* Watermark */}
              <div className="mt-6 pt-4 border-t border-[#175D83]/20 flex items-center justify-center">
                <img
                  src="/Powered by Jotto.png"
                  alt="Powered by Jotto"
                  className="h-6 opacity-60"
                />
              </div>
            </div>

            <div className="flex justify-center mt-6">
              <button
                onClick={() => setStep("email")}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#00E5FF] text-[#112F4D] font-medium hover:bg-[#00E5FF]/80 transition-all"
              >
                Continue
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Step 3: Email */}
        {step === "email" && (
          <div className="animate-fade-in-up">
            <div className="glass-card p-8 max-w-lg mx-auto">
              <div className="flex items-center gap-2 mb-2">
                <Mail className="w-4 h-4 text-[#00E5FF]" />
                <span className="text-sm font-medium text-white/80">
                  Stay in the loop
                </span>
              </div>
              <p className="text-sm text-white/50 mb-6">
                Enter your email to receive updates on your submission. Jotto or
                the company may reach out with a response.
              </p>
              <form onSubmit={handleEmailSubmit} className="space-y-4">
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="your@email.com"
                  className="w-full bg-[#0D2238]/50 border border-[#175D83]/30 rounded-xl px-4 py-3 text-white placeholder-white/30 text-sm focus:outline-none focus:border-[#00E5FF]/40 focus:ring-1 focus:ring-[#00E5FF]/20 transition-all"
                  required
                />
                <button
                  type="submit"
                  disabled={emailSubmitted}
                  className={`w-full inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl text-sm font-medium transition-all ${
                    emailSubmitted
                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                      : "bg-[#00E5FF] text-[#112F4D] hover:bg-[#00E5FF]/80"
                  }`}
                >
                  {emailSubmitted ? (
                    <>
                      <Check className="w-4 h-4" />
                      Saved!
                    </>
                  ) : (
                    <>
                      <Mail className="w-4 h-4" />
                      Save Email
                    </>
                  )}
                </button>
              </form>
              <button
                onClick={() => setStep("share")}
                className="w-full mt-3 text-xs text-white/30 hover:text-white/60 transition-colors py-2"
              >
                Skip for now
              </button>
            </div>
          </div>
        )}

        {/* Step 4: Share */}
        {step === "share" && note && (
          <div className="animate-fade-in-up">
            {/* Generated card image preview */}
            <div className="mb-8">
              <div className="flex items-center gap-2 mb-4">
                <Sparkles className="w-4 h-4 text-[#00E5FF]" />
                <span className="text-sm font-medium text-white/80">
                  Your shareable report card
                </span>
              </div>
              {cardImageUrl ? (
                <div className="rounded-2xl overflow-hidden border border-[#175D83]/30 shadow-2xl">
                  <img
                    src={cardImageUrl}
                    alt="Jotto Report Card"
                    className="w-full h-auto"
                  />
                </div>
              ) : (
                <div className="glass-card p-12 flex items-center justify-center">
                  <div className="flex flex-col items-center gap-3 text-white/50">
                    <div className="w-8 h-8 border-2 border-[#00E5FF] border-t-transparent rounded-full animate-spin" />
                    <span className="text-sm">Generating card...</span>
                  </div>
                </div>
              )}

              {/* Download & Copy buttons */}
              <div className="flex gap-3 mt-4">
                <button
                  onClick={handleDownload}
                  disabled={!cardImageUrl}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#00E5FF] text-[#112F4D] text-sm font-medium hover:bg-[#00E5FF]/80 transition-all disabled:opacity-50"
                >
                  <Download className="w-4 h-4" />
                  Download Image
                </button>
                <button
                  onClick={handleCopyImage}
                  disabled={!cardImageUrl}
                  className={`flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-all disabled:opacity-50 ${
                    copied
                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                      : "bg-[#175D83]/20 border border-[#175D83]/30 text-white/80 hover:bg-[#175D83]/30"
                  }`}
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4" />
                      Copied!
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      Copy Image
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Share to social media */}
            <div className="glass-card p-8">
              <div className="flex items-center gap-2 mb-2">
                <Share2 className="w-4 h-4 text-[#00E5FF]" />
                <span className="text-sm font-medium text-white/80">
                  Share to social media
                </span>
              </div>
              <p className="text-sm text-white/50 mb-6">
                Download the card above and attach it to your post, or click a
                platform to share directly with text.
              </p>

              <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
                {socialLinks.map((social) => (
                  <a
                    key={social.name}
                    href={social.getUrl(shareText, shareUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`flex flex-col items-center gap-2 p-4 rounded-xl bg-[#0D2238]/50 border border-[#175D83]/30 text-white/60 hover:text-[#00E5FF] transition-all ${social.color}`}
                  >
                    {social.icon}
                    <span className="text-[10px] font-medium">
                      {social.name}
                    </span>
                  </a>
                ))}
              </div>
            </div>

            {/* Reset */}
            <div className="flex justify-center mt-8">
              <button
                onClick={handleReset}
                className="inline-flex items-center gap-2 text-sm text-white/40 hover:text-[#00E5FF] transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Start over
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

// Helper: wrap text to fit canvas width
function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let currentLine = "";

  for (const word of words) {
    const testLine = currentLine ? currentLine + " " + word : word;
    if (ctx.measureText(testLine).width > maxWidth && currentLine) {
      lines.push(currentLine);
      currentLine = word;
    } else {
      currentLine = testLine;
    }
  }
  if (currentLine) lines.push(currentLine);
  return lines;
}
