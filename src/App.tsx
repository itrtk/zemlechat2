import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { 
  Plus, 
  ArrowLeft, 
  QrCode, 
  Send, 
  Users, 
  Keyboard, 
  Copy, 
  Check, 
  Camera, 
  LogOut,
  Sparkles,
  AlertTriangle
} from "lucide-react";
import jsQR from "jsqr";
import { Message, ChatState } from "./types";

// Interactive Cyberpunk Custom Neon Profile Image Avatars
const DEFAULT_AVATAR = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100' fill='none'><rect width='100' height='100' fill='%23050505'/><circle cx='50' cy='50' r='46' stroke='%2300f0ff' stroke-width='2' stroke-dasharray='4 4' opacity='0.7'/><circle cx='50' cy='40' r='16' stroke='%2300f0ff' stroke-width='3' opacity='0.8'/><path d='M18,82 C18,65 32,58 50,58 C68,58 82,65 82,82' stroke='%2300f0ff' stroke-width='3' stroke-linecap='round' opacity='0.8'/></svg>";

const renderAvatar = (avatarIdOrUrl: string, className = "w-full h-full") => {
  return (
    <img
      src={avatarIdOrUrl || DEFAULT_AVATAR}
      alt="Custom Profile"
      referrerPolicy="no-referrer"
      className={`${className} object-cover rounded-full h-full w-full`}
    />
  );
};

export default function App() {
  // Screen Router
  const [currentScreen, setCurrentScreen] = useState<
    "identity" | "join-options" | "access-code" | "qr-scan" | "chat"
  >("identity");

  // User Identity & Codes
  const [username, setUsername] = useState("");
  const [tempUsername, setTempUsername] = useState("");
  const [selectedAvatar, setSelectedAvatar] = useState(DEFAULT_AVATAR);
  const [chatCode, setChatCode] = useState("");
  const [inputCode, setInputCode] = useState(""); // for manual 6-digit code entry
  const [scannedCode, setScannedCode] = useState("");

  // Chat Data Sync
  const [chatState, setChatState] = useState<ChatState | null>(null);
  const [messageText, setMessageText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // QR Modal Share Toggle
  const [showQrModal, setShowQrModal] = useState(false);
  const [copied, setCopied] = useState(false);

  // Camera & Scanning States
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Chat Message Scroll Management
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // Custom Avatar File Input
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const MAX_WIDTH = 120;
        const MAX_HEIGHT = 120;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_WIDTH) {
            height *= MAX_WIDTH / width;
            width = MAX_WIDTH;
          }
        } else {
          if (height > MAX_HEIGHT) {
            width *= MAX_HEIGHT / height;
            height = MAX_HEIGHT;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL("image/jpeg", 0.7);
          setSelectedAvatar(dataUrl);
        }
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  // Detect query param "?join=123456" for instant frictionless joining
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const joinCode = params.get("join");
    if (joinCode && /^\d{6}$/.test(joinCode)) {
      setInputCode(joinCode);
      setChatCode(joinCode);
      setCurrentScreen("identity");
      setSuccess(`Знайдено код запрошення: ${joinCode}`);
      setTimeout(() => setSuccess(null), 4000);
    }
  }, []);

  // Sync real-time data via Server-Sent Events (SSE)
  useEffect(() => {
    if (!chatCode) return;

    setError(null);
    const streamUrl = `${window.location.origin}/api/chat/${chatCode}/stream`;
    const eventSource = new EventSource(streamUrl);

    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.error) {
          setError(data.error);
          setCurrentScreen("identity");
          setChatCode("");
        } else {
          setChatState(data);
        }
      } catch (e) {
        console.warn("Помилка парсингу SSE даних:", e);
      }
    };

    eventSource.onerror = (err) => {
      // EventSource automatically handles reconnection. We log as a warning to keep consoles clean.
      console.warn("SSE connection closed or reconnecting:", err);
    };

    return () => {
      eventSource.close();
    };
  }, [chatCode]);

  // Scroll to bottom of chat on new messages
  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [chatState?.messages]);

  // Camera initialization logic inside qr-scan screen
  useEffect(() => {
    if (currentScreen !== "qr-scan") return;

    let active = true;
    let stream: MediaStream | null = null;
    let lastScanTime = 0;
    setCameraError(null);

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment" } })
      .then((s) => {
        stream = s;
        if (videoRef.current && active) {
          videoRef.current.srcObject = s;
          videoRef.current.setAttribute("playsinline", "true"); // critical iOS support
          videoRef.current.play().catch((err) => {
            console.error("Video play failed:", err);
          });
          requestAnimationFrame(scanTick);
        }
      })
      .catch((err) => {
        console.error("Camera access denied/error:", err);
        setCameraError(
          "Камеру не знайдено або доступ заблоковано. Будь ласка, введіть код вручну."
        );
      });

    function scanTick() {
      if (!active) return;

      const video = videoRef.current;
      const canvas = canvasRef.current;

      if (
        video &&
        canvas &&
        video.readyState === video.HAVE_ENOUGH_DATA
      ) {
        const now = Date.now();
        if (now - lastScanTime > 300) {
          lastScanTime = now;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (ctx) {
            // Draw into a smaller canvas to significantly speed up readback and jsQR execution
            const maxDimension = 320;
            const scale = Math.min(1, maxDimension / Math.max(video.videoWidth, video.videoHeight));
            canvas.width = video.videoWidth * scale;
            canvas.height = video.videoHeight * scale;
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const qrCode = jsQR(
              imageData.data,
              imageData.width,
              imageData.height,
              { inversionAttempts: "dontInvert" }
            );

            if (qrCode) {
              const data = qrCode.data.trim();
              let matchedCode = "";

              if (/^\d{6}$/.test(data)) {
                matchedCode = data;
              } else {
                try {
                  const url = new URL(data);
                  const joinParam = url.searchParams.get("join");
                  if (joinParam && /^\d{6}$/.test(joinParam)) {
                    matchedCode = joinParam;
                  }
                } catch (e) {
                  // Not a full URL, scan for a 6-digit substring
                  const regexMatch = data.match(/\b\d{6}\b/);
                  if (regexMatch) {
                    matchedCode = regexMatch[0];
                  }
                }
              }

              if (matchedCode) {
                if (navigator.vibrate) navigator.vibrate(100);
                setInputCode(matchedCode);
                setSuccess(`QR Код розпізнано: ${matchedCode}`);
                setTimeout(() => setSuccess(null), 3000);
                setCurrentScreen("access-code");
                active = false;
                return;
              }
            }
          }
        }
      }

      if (active) {
        requestAnimationFrame(scanTick);
      }
    }

    return () => {
      active = false;
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, [currentScreen]);

  // Action handlers
  const handleCreateChat = async () => {
    if (!tempUsername.trim()) {
      setError("Ім'я користувача обов'язкове для створення чату!");
      return;
    }
    setError(null);

    try {
      const response = await fetch("/api/chat/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: tempUsername, avatar: selectedAvatar }),
      });
      const data = await response.json();

      if (response.ok) {
        setUsername(data.username);
        setChatCode(data.code);
        setCurrentScreen("chat");
      } else {
        setError(data.error || "Не вдалося створити чат.");
      }
    } catch (e) {
      console.error(e);
      setError("Помилка з'єднання з сервером.");
    }
  };

  const handleJoinChat = () => {
    if (!tempUsername.trim()) {
      setError("Ім'я користувача обов'язкове для приєднання до чату!");
      return;
    }
    setError(null);
    setUsername(tempUsername.trim());
    setCurrentScreen("join-options");
  };

  const submitAccessCode = async (codeToSubmit = inputCode) => {
    if (!codeToSubmit || codeToSubmit.length !== 6) {
      setError("Код повинен складатися з 6 цифр.");
      return;
    }
    setError(null);

    try {
      const response = await fetch("/api/chat/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: codeToSubmit, username, avatar: selectedAvatar }),
      });
      const data = await response.json();

      if (response.ok) {
        setChatCode(codeToSubmit);
        setCurrentScreen("chat");
      } else {
        setError(data.error || "Не вдалося підключитися.");
      }
    } catch (e) {
      console.error(e);
      setError("Помилка з'єднання з сервером.");
    }
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!messageText.trim() || !chatCode) return;

    const currentMsg = messageText.trim();
    setMessageText("");

    try {
      const response = await fetch(`/api/chat/${chatCode}/message`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sender: username, text: currentMsg }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Не вдалося надіслати повідомлення.");
      }
    } catch (err) {
      console.error(err);
      setError("Помилка відправки.");
    }
  };

  const handleLeaveChat = async () => {
    if (chatCode && username) {
      try {
        await fetch(`/api/chat/${chatCode}/leave`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username }),
        });
      } catch (err) {
        console.error(err);
      }
    }
    setChatCode("");
    setChatState(null);
    setCurrentScreen("identity");
  };

  // Keyboard keypad functions for the Access Code screen
  const appendDigit = (digit: string) => {
    if (inputCode.length < 6) {
      setError(null);
      setInputCode((prev) => prev + digit);
    }
  };

  const deleteDigit = () => {
    setInputCode((prev) => prev.slice(0, -1));
  };

  const clearAllDigits = () => {
    setInputCode("");
  };

  const copyShareLink = () => {
    const isDev = window.location.hostname.includes("localhost") || 
                  window.location.hostname.includes("127.0.0.1") || 
                  window.location.hostname.includes("run.app") ||
                  window.location.hostname.includes("google.com");
    const origin = isDev ? window.location.origin : "https://zemlechat2.netlify.app";
    const shareUrl = `${origin}/?join=${chatCode}`;
    navigator.clipboard.writeText(shareUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  // Pre-configured QR code API URL using qrserver.com
  const isDev = typeof window !== "undefined" && (
    window.location.hostname.includes("localhost") || 
    window.location.hostname.includes("127.0.0.1") || 
    window.location.hostname.includes("run.app") ||
    window.location.hostname.includes("google.com")
  );
  const qrBaseUrl = isDev ? window.location.origin : "https://zemlechat2.netlify.app";
  const qrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=250x250&color=00f0ff&bgcolor=000000&data=${encodeURIComponent(
    `${qrBaseUrl}/?join=${chatCode}`
  )}`;

  return (
    <div className="min-h-screen bg-[#000000] text-[#e2e2e2] flex flex-col items-center justify-center font-sans relative overflow-hidden px-4 select-none">
      
      {/* Background Cyber Glow Dust */}
      <div className="absolute inset-0 pointer-events-none z-0">
        <div className="absolute top-[-10%] left-[-10%] w-[50%] h-[50%] bg-[#7213ff]/5 blur-[120px] rounded-full"></div>
        <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] bg-[#00f0ff]/5 blur-[120px] rounded-full"></div>
      </div>

      {/* Main Container - Framed Smartphone style for premium UI representation */}
      <div className="z-10 w-full max-w-md bg-[#000000] border border-[#1f1f1f] shadow-[0_0_40px_rgba(0,240,255,0.06)] h-[90vh] max-h-[850px] rounded-2xl flex flex-col relative overflow-hidden">
        
        {/* Subtle Scanline Glitch Grid Overlay */}
        <div className="scanline"></div>

        {/* Dynamic Global Status/Error Overlay Banner */}
        <AnimatePresence>
          {error && (
            <motion.div
              initial={{ y: -100, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -100, opacity: 0 }}
              className="absolute top-0 inset-x-0 z-50 bg-red-950/95 border-b border-red-500 text-red-200 px-4 py-3 text-sm flex items-center gap-2"
            >
              <AlertTriangle className="w-4 h-4 text-red-400 flex-shrink-0" />
              <span className="font-mono flex-grow text-xs">{error}</span>
              <button
                onClick={() => setError(null)}
                className="text-red-400 hover:text-red-200 font-bold ml-2 text-xs"
              >
                ✕
              </button>
            </motion.div>
          )}

          {success && (
            <motion.div
              initial={{ y: -100, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -100, opacity: 0 }}
              className="absolute top-0 inset-x-0 z-50 bg-[#002022]/95 border-b border-[#00f0ff] text-[#dbfcff] px-4 py-3 text-sm flex items-center gap-2"
            >
              <Sparkles className="w-4 h-4 text-[#00f0ff] flex-shrink-0" />
              <span className="font-mono flex-grow text-xs">{success}</span>
              <button
                onClick={() => setSuccess(null)}
                className="text-[#00f0ff] hover:text-white font-bold ml-2 text-xs"
              >
                ✕
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* SCREENS CONTAINER */}
        <div className="flex-1 flex flex-col h-full overflow-hidden">
          
          <AnimatePresence mode="wait">
            
            {/* 2. IDENTITY SCREEN (Username input) */}
            {currentScreen === "identity" && (
              <motion.div
                key="identity"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="flex-grow flex flex-col justify-between p-6 h-full"
              >
                <div></div>

                <div className="w-full flex flex-col text-center">
                  {/* Top Brand */}
                  <div className="flex items-start justify-center mb-10">
                    <h1 className="font-headline text-3xl font-extrabold tracking-[0.12em] text-[#00f0ff] drop-shadow-[0_0_12px_rgba(0,240,255,0.7)] uppercase">
                      ZEMLECHAT
                    </h1>
                    <span className="font-mono text-xs font-bold text-[#ff00ff] drop-shadow-[0_0_10px_rgba(255,0,255,0.8)] border border-[#ff00ff]/40 px-1 py-0.5 rounded ml-2 rotate-3 animate-pulse">
                      2.0
                    </span>
                  </div>

                  {/* Profile image selection circle */}
                  <div className="flex flex-col items-center mb-8">
                    <label className="block font-mono text-[9px] text-[#849495] tracking-[0.25em] uppercase mb-4 text-center">
                      SELECT SECURE IDENTITY AVATAR
                    </label>
                    
                    {/* Hidden file input */}
                    <input
                      type="file"
                      ref={fileInputRef}
                      onChange={handleFileChange}
                      accept="image/*"
                      className="hidden"
                    />

                    {/* Big Active Selected Circle */}
                    <div
                      onClick={() => fileInputRef.current?.click()}
                      className="relative w-20 h-20 mb-4 group cursor-pointer"
                      title="Click to open gallery and choose custom image"
                    >
                      <div className="absolute inset-0 bg-gradient-to-r from-[#00f0ff] to-[#ff00ff] rounded-full blur-xl opacity-35 group-hover:opacity-55 transition-opacity"></div>
                      <div className="relative w-20 h-20 rounded-full border border-[#00f0ff] group-hover:border-[#ff00ff] bg-black p-3.5 flex items-center justify-center shadow-[0_0_15px_rgba(0,240,255,0.35)] transition-colors overflow-hidden">
                        {renderAvatar(selectedAvatar, "w-full h-full drop-shadow-[0_0_6px_rgba(0,240,255,0.5)]")}
                        
                        {/* Hover Overlay */}
                        <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center transition-opacity duration-200">
                          <Camera className="w-5 h-5 text-[#00f0ff] drop-shadow-[0_0_5px_rgba(0,240,255,0.7)] mb-0.5" />
                          <span className="font-mono text-[7px] text-[#00f0ff] tracking-wider uppercase">GALLERY</span>
                        </div>
                      </div>
                    </div>

                    {/* Small Selectors / Custom upload info */}
                    <div className="flex flex-col items-center gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-4 py-2 bg-transparent border border-[#00f0ff] hover:bg-[#00f0ff]/10 text-[#00f0ff] font-mono text-[10px] tracking-widest uppercase transition-all duration-200 active:scale-95 shadow-[0_0_10px_rgba(0,240,255,0.15)] flex items-center gap-1.5"
                        title="Upload Custom Image from Gallery"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        ОБРАТИ З ГАЛЕРЕЇ / CHOOSE IMAGE
                      </button>
                      
                      {selectedAvatar !== DEFAULT_AVATAR && (
                        <button
                          type="button"
                          onClick={() => setSelectedAvatar(DEFAULT_AVATAR)}
                          className="text-gray-500 hover:text-red-400 font-mono text-[9px] tracking-wider uppercase transition-colors"
                        >
                          Скинути до стандартного / RESET TO DEFAULT
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Input block */}
                  <div className="text-left mb-12">
                    <label className="block font-mono text-[10px] text-[#849495] tracking-[0.2em] uppercase mb-2">
                      IDENTITY
                    </label>
                    
                    <div className="relative border-b border-[#3b494b] focus-within:border-[#00f0ff] transition-colors py-2">
                      <input
                        type="text"
                        value={tempUsername}
                        onChange={(e) => {
                          setTempUsername(e.target.value.slice(0, 15));
                          setError(null);
                        }}
                        placeholder="Enter your username"
                        className="w-full bg-transparent border-none outline-none text-white font-mono text-base tracking-wide placeholder-gray-600 focus:ring-0 px-0"
                      />
                    </div>
                  </div>
                </div>

                {/* Identity Actions: Exactly match the 2nd screenshot */}
                <div className="flex flex-col gap-4 mb-10 w-full">
                  {/* CREATE A CHAT - Only + CREATE A CHAT, no other pluses */}
                  <button
                    onClick={handleCreateChat}
                    className="w-full bg-[#00f0ff] text-black font-mono font-medium py-3.5 px-6 tracking-widest uppercase text-[11px] rounded-none active:scale-95 transition-transform shadow-[0_0_12px_rgba(0,240,255,0.2)] flex items-center justify-center"
                  >
                    + CREATE A CHAT
                  </button>

                  {/* JOIN A CHAT */}
                  <button
                    onClick={handleJoinChat}
                    className="w-full bg-transparent border border-[#00f0ff] text-[#00f0ff] font-mono font-medium py-3.5 px-6 tracking-widest uppercase text-[11px] rounded-none active:scale-95 transition-transform hover:bg-[#00f0ff]/5 flex items-center justify-center"
                  >
                    JOIN A CHAT
                  </button>
                </div>
              </motion.div>
            )}

            {/* 3. JOIN OPTIONS SCREEN (Access code vs Scan QR) */}
            {currentScreen === "join-options" && (
              <motion.div
                key="join-options"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="flex-grow flex flex-col justify-between p-6 h-full"
              >
                {/* Header Navigation */}
                <div className="flex items-center justify-between">
                  <button
                    onClick={() => setCurrentScreen("identity")}
                    className="p-2 -ml-2 text-[#00f0ff] hover:text-[#ff00ff] active:scale-95 transition-transform"
                  >
                    <ArrowLeft className="w-6 h-6" />
                  </button>
                  <span className="font-mono text-[10px] text-gray-500 tracking-widest uppercase">SELECT PATH</span>
                  <div className="w-10"></div>
                </div>

                {/* Big Action Zones */}
                <div className="flex flex-col gap-6 my-auto">
                  
                  {/* Enter Access Code Button */}
                  <button
                    onClick={() => {
                      setError(null);
                      setCurrentScreen("access-code");
                    }}
                    className="group relative w-full h-36 flex flex-col items-center justify-center gap-3 transition-all duration-300 active:scale-95 rounded-none"
                  >
                    {/* Glowing Box */}
                    <div className="absolute inset-0 neon-cyan opacity-40 group-hover:opacity-100 transition-opacity rounded-none"></div>
                    {/* Corners */}
                    <div className="absolute inset-0 corner-l corner-cyan"></div>
                    {/* Content */}
                    <Keyboard className="w-10 h-10 text-[#00f0ff] group-hover:scale-105 transition-transform" />
                    <span className="font-mono text-[11px] text-[#00f0ff] tracking-[0.2em] font-medium uppercase mt-2">
                      ENTER ACCESS CODE
                    </span>
                  </button>

                  {/* Scan QR Code Button */}
                  <button
                    onClick={() => {
                      setError(null);
                      setCurrentScreen("qr-scan");
                    }}
                    className="group relative w-full h-36 flex flex-col items-center justify-center gap-3 transition-all duration-300 active:scale-95 rounded-none"
                  >
                    {/* Glowing Box */}
                    <div className="absolute inset-0 neon-magenta opacity-40 group-hover:opacity-100 transition-opacity rounded-none"></div>
                    {/* Corners */}
                    <div className="absolute inset-0 corner-l corner-magenta"></div>
                    {/* Content */}
                    <QrCode className="w-10 h-10 text-[#ff00ff] group-hover:scale-105 transition-transform" />
                    <span className="font-mono text-[11px] text-[#ff00ff] tracking-[0.2em] font-medium uppercase mt-2">
                      SCAN QR CODE
                    </span>
                  </button>

                </div>

                <div className="text-center font-mono text-[10px] text-gray-500 tracking-wider">
                  IDENTITY: <span className="text-[#00f0ff]">{username}</span>
                </div>
              </motion.div>
            )}

            {/* 4. ACCESS CODE SCREEN (Custom keypad input) */}
            {currentScreen === "access-code" && (
              <motion.div
                key="access-code"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="flex-grow flex flex-col justify-between p-6 overflow-hidden"
              >
                {/* Header Nav */}
                <div className="flex items-center justify-between">
                  <button
                    onClick={() => setCurrentScreen("join-options")}
                    className="p-2 -ml-2 text-[#00f0ff] hover:text-[#ff00ff] active:scale-95 transition-transform"
                  >
                    <ArrowLeft className="w-6 h-6" />
                  </button>
                  <h2 className="font-headline text-md font-bold text-white uppercase tracking-wider">
                    ACCESS CODE
                  </h2>
                  <div className="w-10"></div>
                </div>

                {/* Code visual block */}
                <div className="text-center mt-4">
                  <p className="font-mono text-[10px] text-gray-400 mb-6 uppercase tracking-widest">
                    ENTER AUTHORIZATION CODE
                  </p>
                  
                  {/* Displays 6 boxes for code digits */}
                  <div className="flex justify-center gap-2 max-w-sm mx-auto">
                    {[0, 1, 2, 3, 4, 5].map((index) => {
                      const val = inputCode[index] || "";
                      const isActive = index === inputCode.length;
                      return (
                        <div
                          key={index}
                          className={`w-12 h-16 rounded-none border flex items-center justify-center font-headline text-2xl text-[#dbfcff] relative overflow-hidden transition-all duration-150 ${
                            isActive
                              ? "border-[#00f0ff] bg-[#00f0ff]/5 shadow-[0_0_12px_rgba(0,240,255,0.2)]"
                              : "border-[#1A1A1A] bg-black"
                          }`}
                        >
                          {/* Top-left glow tip */}
                          <div className="absolute top-0 left-0 w-1 h-1 bg-[#00f0ff]/50"></div>
                          {val}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Space buffer */}
                <div className="flex-grow"></div>

                {/* Keypad controls */}
                <div className="w-full max-w-sm mx-auto grid grid-cols-3 gap-3 mb-6">
                  {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((num) => (
                    <button
                      key={num}
                      onClick={() => appendDigit(num)}
                      className="h-14 font-mono text-lg text-white flex items-center justify-center border border-[#1f1f1f] rounded-none active:bg-[#00f0ff]/10 active:border-[#00f0ff]/50 transition-all active:scale-95"
                    >
                      {num}
                    </button>
                  ))}
                  
                  <button
                    onClick={clearAllDigits}
                    className="h-14 font-mono text-[10px] text-red-400/80 hover:text-red-400 tracking-wider flex items-center justify-center border border-[#1f1f1f]/60 rounded-none active:scale-95 transition-transform uppercase"
                  >
                    CLEAR
                  </button>

                  <button
                    onClick={() => appendDigit("0")}
                    className="h-14 font-mono text-lg text-white flex items-center justify-center border border-[#1f1f1f] rounded-none active:bg-[#00f0ff]/10 active:border-[#00f0ff]/50 transition-all active:scale-95"
                  >
                    0
                  </button>

                  <button
                    onClick={deleteDigit}
                    className="h-14 font-mono text-[#00f0ff]/70 hover:text-[#00f0ff] flex items-center justify-center border border-[#1f1f1f] rounded-none active:scale-95 transition-transform"
                  >
                    ⌫
                  </button>
                </div>

                {/* Action button */}
                <button
                  onClick={() => submitAccessCode()}
                  disabled={inputCode.length !== 6}
                  className={`w-full py-4 font-mono font-medium text-[11px] tracking-[0.25em] uppercase rounded-none transition-all duration-300 ${
                    inputCode.length === 6
                      ? "bg-[#00f0ff] text-black shadow-[0_0_20px_rgba(0,240,255,0.4)] hover:opacity-95"
                      : "bg-[#1f1f1f] text-gray-500 opacity-50 cursor-not-allowed"
                  }`}
                >
                  CONNECT
                </button>
              </motion.div>
            )}

            {/* 5. QR SCANNER SCREEN */}
            {currentScreen === "qr-scan" && (
              <motion.div
                key="qr-scan"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="flex-grow flex flex-col justify-between p-6"
              >
                {/* Header Nav */}
                <div className="flex items-center justify-between">
                  <button
                    onClick={() => setCurrentScreen("join-options")}
                    className="p-2 -ml-2 text-[#00f0ff] hover:text-[#ff00ff] active:scale-95 transition-transform"
                  >
                    <ArrowLeft className="w-6 h-6" />
                  </button>
                  <h2 className="font-headline text-md font-bold text-white uppercase tracking-wider">
                    QR SCANNER
                  </h2>
                  <div className="w-10"></div>
                </div>

                {/* Viewfinder stream */}
                <div className="flex-grow flex flex-col items-center justify-center my-4">
                  <div className="w-64 h-64 border-2 border-[#ff00ff] rounded-none flex items-center justify-center relative overflow-hidden bg-black shadow-[0_0_25px_rgba(255,0,255,0.15)]">
                    
                    {/* Interactive green target lines */}
                    <div className="absolute inset-0 corner-l corner-magenta"></div>

                    {/* Camera simulation or real camera stream */}
                    {cameraError ? (
                      <div className="p-4 text-center text-xs text-red-400 font-mono">
                        <AlertTriangle className="w-8 h-8 text-red-400 mx-auto mb-2 animate-bounce" />
                        {cameraError}
                      </div>
                    ) : (
                      <>
                        <video
                          ref={videoRef}
                          className="w-full h-full object-cover"
                          muted
                        />
                        <canvas ref={canvasRef} className="hidden" />
                        
                        {/* Animated Laser Scanning Line */}
                        <motion.div
                          animate={{ y: [0, 248, 0] }}
                          transition={{ repeat: Infinity, duration: 2.5, ease: "linear" }}
                          className="absolute left-0 w-full h-[2px] bg-red-500 shadow-[0_0_8px_red]"
                        />
                      </>
                    )}

                    <div className="absolute bottom-3 text-[9px] font-mono text-gray-500 tracking-widest uppercase">
                      ALIGN QR CODE WITHIN FRAME
                    </div>
                  </div>

                  {/* Manual fallback option */}
                  <div className="mt-8 text-center max-w-xs">
                    <p className="font-mono text-[9px] text-gray-500 mb-2 uppercase tracking-widest">
                      OR ENTER CODE MANUALLY
                    </p>
                    <button
                      onClick={() => setCurrentScreen("access-code")}
                      className="text-[#00f0ff] font-mono text-xs hover:underline uppercase tracking-[0.2em]"
                    >
                      USE KEYBOARD
                    </button>
                  </div>
                </div>

                <div className="w-full">
                  <button
                    disabled
                    className="w-full py-4 font-mono font-medium text-[11px] tracking-widest uppercase rounded-none bg-[#1f1f1f] text-gray-500 opacity-40 cursor-not-allowed"
                  >
                    WAITING FOR SCAN...
                  </button>
                </div>
              </motion.div>
            )}

            {/* 6. CHAT ROOM SCREEN (Encrypted message list & real-time streams) */}
            {currentScreen === "chat" && chatState && (
              <motion.div
                key="chat"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="flex-grow flex flex-col h-full overflow-hidden justify-between relative"
              >
                {/* Header of Chat */}
                <header className="border-b border-[#1f1f1f] bg-black/90 py-3 px-4 flex items-center justify-between z-30">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleLeaveChat}
                      className="p-1 -ml-1 text-gray-400 hover:text-red-400 transition-colors"
                      title="Вийти з чату"
                    >
                      <LogOut className="w-5 h-5" />
                    </button>
                    
                    {/* Displays code on top of the chat */}
                    <div className="flex items-center gap-1.5 ml-1">
                      <span className="font-mono text-sm text-[#00f0ff] tracking-widest font-bold uppercase">
                        ({chatCode})
                      </span>
                      
                      {/* Press to generate QR code */}
                      <button
                        onClick={() => setShowQrModal(true)}
                        className="text-[#00f0ff]/80 hover:text-[#00f0ff] active:scale-90 transition-transform p-1 rounded hover:bg-gray-900"
                        title="Згенерувати QR-код чату"
                      >
                        <QrCode className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Participant limit counter (Max 5) */}
                  <div className="flex items-center gap-1.5 bg-[#131313] border border-[#2a2a2a] px-2 py-1 rounded-md">
                    <Users className="w-3.5 h-3.5 text-gray-400" />
                    <span className="font-mono text-[10px] text-gray-300 font-bold">
                      {chatState.users.length}/5
                    </span>
                  </div>
                </header>

                {/* Sub-Header: Connected users ribbon */}
                <div className="bg-[#090909] border-b border-[#131313] px-4 py-1.5 flex items-center gap-2 overflow-x-auto whitespace-nowrap scrollbar-none z-20">
                  <span className="font-mono text-[9px] text-gray-500 uppercase tracking-wider flex-shrink-0">
                    МЕРЕЖА:
                  </span>
                  {chatState.users.map((u, i) => {
                    const avId = chatState.avatars?.[u] || DEFAULT_AVATAR;
                    return (
                      <span
                        key={i}
                        className={`font-mono text-[10px] px-2 py-0.5 rounded border flex items-center gap-1.5 ${
                          u === username
                            ? "border-[#00f0ff]/30 text-[#00f0ff] bg-[#00f0ff]/5"
                            : i % 2 === 1
                            ? "border-[#ff00ff]/30 text-[#ff00ff] bg-[#ff00ff]/5"
                            : "border-gray-800 text-gray-400"
                        }`}
                      >
                        <div className="w-3.5 h-3.5 flex-shrink-0 rounded-full overflow-hidden">
                          {renderAvatar(avId, "w-full h-full")}
                        </div>
                        {u}
                      </span>
                    );
                  })}
                </div>

                {/* Message stream area */}
                <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 message-stream bg-[#000]/60 z-10 flex flex-col">
                  {chatState.messages.map((msg) => {
                    const isSystem = msg.sender === "System";
                    const isSelf = msg.sender === username;

                    if (isSystem) {
                      return (
                        <div
                          key={msg.id}
                          className="w-full flex justify-center my-2"
                        >
                          <div className="max-w-[90%] bg-transparent border-y border-[#1a1a1a] py-1 px-4 text-center">
                            <p className="font-mono text-[10px] text-[#849495] tracking-wider uppercase leading-relaxed">
                              {msg.text}
                            </p>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col max-w-[85%] ${
                          isSelf ? "self-end items-end" : "self-start items-start"
                        }`}
                      >
                        {/* Sender info name tag */}
                        <span className="font-mono text-[10px] text-gray-500 uppercase tracking-widest mb-1 px-1">
                          {isSelf ? "Ви" : msg.sender}
                        </span>

                        <div className="flex items-start gap-2 w-full justify-end">
                          {/* Avatar representation for others */}
                          {!isSelf && (
                            <div className="w-7 h-7 rounded-full border border-[#ff00ff]/40 flex-shrink-0 shadow-[0_0_6px_rgba(255,0,255,0.2)] overflow-hidden flex items-center justify-center bg-gray-950 p-0.5">
                              {renderAvatar(chatState.avatars?.[msg.sender] || DEFAULT_AVATAR, "w-full h-full")}
                            </div>
                          )}

                          {/* Message bubble */}
                          <div
                            className={`px-3 py-2 bg-transparent border-l-2 text-sm leading-relaxed ${
                              isSelf
                                ? "border-[#00f0ff] shadow-[inset_4px_0_10px_-4px_rgba(0,240,255,0.15)] text-[#e2e2e2]"
                                : msg.isMagenta
                                ? "border-[#ff00ff] shadow-[inset_4px_0_10px_-4px_rgba(255,0,255,0.15)] text-[#e2e2e2]"
                                : "border-gray-700 text-gray-300"
                            }`}
                          >
                            <p className="font-mono text-xs break-all whitespace-pre-wrap">
                              {msg.text}
                            </p>
                          </div>

                          {/* Avatar representation for self */}
                          {isSelf && (
                            <div className="w-7 h-7 rounded-full border border-[#00f0ff]/40 flex-shrink-0 shadow-[0_0_6px_rgba(0,240,255,0.2)] overflow-hidden flex items-center justify-center bg-gray-950 p-0.5">
                              {renderAvatar(chatState.avatars?.[msg.sender] || DEFAULT_AVATAR, "w-full h-full")}
                            </div>
                          )}
                        </div>

                        {/* Timestamp */}
                        <span className="mt-1 font-mono text-[9px] text-gray-600 uppercase tracking-widest px-1">
                          {msg.timestamp}
                        </span>
                      </div>
                    );
                  })}
                  <div ref={messagesEndRef} />
                </div>

                {/* Input form footer */}
                <footer className="border-t border-[#1f1f1f] bg-black/90 p-4 z-20">
                  <form
                    onSubmit={handleSendMessage}
                    className="flex items-center gap-2"
                  >
                    <div className="flex-grow flex items-center border border-[#3b494b] focus-within:border-[#00f0ff] rounded-md px-3 bg-black/50 transition-colors">
                      <input
                        type="text"
                        value={messageText}
                        onChange={(e) => setMessageText(e.target.value)}
                        placeholder="Введіть дані..."
                        className="w-full bg-transparent border-none py-3 outline-none text-white font-mono text-base placeholder-gray-600 focus:ring-0"
                      />
                    </div>
                    <button
                      type="submit"
                      className="flex items-center justify-center h-11 w-11 border border-[#00f0ff] text-[#00f0ff] hover:bg-[#00f0ff] hover:text-black transition-all rounded-md active:scale-95"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </form>
                </footer>
              </motion.div>
            )}

          </AnimatePresence>

        </div>

      </div>

      {/* DETAILED NEON OVERLAY DIALOG FOR WEB QR SHARING */}
      <AnimatePresence>
        {showQrModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 px-4"
          >
            {/* Backdrop Glow */}
            <div className="absolute inset-0 bg-radial-gradient from-[#00f0ff]/10 to-transparent pointer-events-none"></div>

            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="w-full max-w-sm bg-black border border-[#00f0ff] p-6 rounded-xl relative overflow-hidden shadow-[0_0_40px_rgba(0,240,255,0.2)]"
            >
              {/* Corner indicators */}
              <div className="absolute inset-0 corner-l corner-cyan"></div>

              {/* Close Button */}
              <button
                onClick={() => setShowQrModal(false)}
                className="absolute top-4 right-4 text-gray-500 hover:text-[#00f0ff] font-bold text-sm p-1 font-mono"
              >
                ✕
              </button>

              <div className="text-center">
                <h3 className="font-headline text-lg font-bold text-white uppercase tracking-tight mb-2">
                  Поділитися чатом
                </h3>
                
                <p className="font-mono text-[10px] text-[#00f0ff] tracking-widest uppercase mb-6">
                  КОД: {chatCode}
                </p>

                {/* QR Code Container */}
                <div className="w-56 h-56 mx-auto bg-black border border-[#1f1f1f] rounded-lg p-3 flex items-center justify-center relative mb-6">
                  <img
                    src={qrCodeUrl}
                    alt={`QR Code for room ${chatCode}`}
                    className="w-full h-full object-contain"
                  />
                </div>

                <p className="font-sans text-xs text-gray-400 mb-6 leading-relaxed">
                  Інші користувачі можуть відсканувати цей QR-код камерою свого пристрою, щоб негайно підключитися.
                </p>

                {/* Action buttons */}
                <div className="flex gap-3">
                  <button
                    onClick={copyShareLink}
                    className="flex-1 py-3 border border-[#00f0ff] text-[#00f0ff] hover:bg-[#00f0ff]/5 font-mono text-[10px] tracking-wider uppercase rounded-md flex items-center justify-center gap-2 active:scale-95 transition-transform"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#00f0ff]" />
                        Скопійовано!
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Копіювати лінк
                      </>
                    )}
                  </button>

                  <button
                    onClick={() => setShowQrModal(false)}
                    className="flex-1 py-3 bg-[#00f0ff] text-black font-mono text-[10px] tracking-wider uppercase rounded-md font-bold active:scale-95 transition-transform hover:opacity-95"
                  >
                    Закрити
                  </button>
                </div>

              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

    </div>
  );
}
