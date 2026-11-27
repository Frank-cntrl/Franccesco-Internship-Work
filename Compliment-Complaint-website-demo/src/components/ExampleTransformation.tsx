"use client";

import { useState, useEffect } from "react";
import { AlertCircle, Heart, ArrowRight, Sparkles } from "lucide-react";
import { demoExamples } from "@/data/demos";

export default function ExampleTransformation() {
  const [activeType, setActiveType] = useState<"complaint" | "compliment">(
    "complaint"
  );
  const [showReport, setShowReport] = useState(false);
  const [isTransforming, setIsTransforming] = useState(false);

  const example = demoExamples.find((d) => d.type === activeType)!;

  useEffect(() => {
    setShowReport(false);
    setIsTransforming(false);
  }, [activeType]);

  const handleTransform = () => {
    setIsTransforming(true);
    setShowReport(false);
    setTimeout(() => {
      setShowReport(true);
      setIsTransforming(false);
    }, 1500);
  };

  return (
    <section id="examples" className="py-24 relative">
      <div className="absolute bottom-0 left-0 w-[600px] h-[600px] rounded-full bg-[#175D83]/10 blur-[120px] pointer-events-none" />

      <div className="max-w-7xl mx-auto px-6">
        <div className="text-center mb-12">
          <h2 className="text-3xl sm:text-4xl font-bold mb-4 text-white">
            See the <span className="gradient-text-warm">Transformation</span>
          </h2>
          <p className="text-white/60 max-w-2xl mx-auto">
            Watch how Jotto turns unstructured feedback into a clean, actionable
            report. Toggle between a complaint and a compliment.
          </p>
        </div>

        {/* Toggle */}
        <div className="flex justify-center mb-10">
          <div className="inline-flex rounded-xl bg-[#0D2238]/50 border border-[#175D83]/30 p-1">
            <button
              onClick={() => setActiveType("complaint")}
              className={`flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium transition-all ${
                activeType === "complaint"
                  ? "bg-red-500/20 text-red-300 border border-red-500/30"
                  : "text-white/60 hover:text-white"
              }`}
            >
              <AlertCircle className="w-4 h-4" />
              Complaint
            </button>
            <button
              onClick={() => setActiveType("compliment")}
              className={`flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium transition-all ${
                activeType === "compliment"
                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                  : "text-white/60 hover:text-white"
              }`}
            >
              <Heart className="w-4 h-4" />
              Compliment
            </button>
          </div>
        </div>

        {/* Demo area */}
        <div className="grid lg:grid-cols-[1fr_auto_1fr] gap-6 items-start">
          {/* Raw input */}
          <div className="glass-card p-6">
            <div className="flex items-center gap-2 mb-4">
              <div
                className={`w-2 h-2 rounded-full ${
                  activeType === "complaint" ? "bg-red-400" : "bg-emerald-400"
                }`}
              />
              <span className="text-xs font-mono text-white/40 uppercase tracking-wider">
                Raw Input
              </span>
            </div>
            <p className="text-white/80 leading-relaxed text-[15px] italic">
              &ldquo;{example.rawInput}&rdquo;
            </p>
            <div className="mt-4 flex items-center gap-2 text-xs text-white/40">
              <span className="px-2 py-0.5 rounded bg-[#175D83]/20 border border-[#175D83]/20">
                Text submission
              </span>
              <span>&middot;</span>
              <span>{example.rawInput.split(" ").length} words</span>
            </div>
          </div>

          {/* Arrow / Transform button */}
          <div className="flex flex-col items-center justify-center gap-3 py-8 lg:py-0 lg:mt-20">
            <button
              onClick={handleTransform}
              disabled={isTransforming}
              className={`group relative w-14 h-14 rounded-2xl flex items-center justify-center transition-all ${
                isTransforming
                  ? "bg-[#00E5FF]/20 border border-[#00E5FF]/30"
                  : showReport
                  ? "bg-emerald-500/20 border border-emerald-500/30"
                  : "bg-[#00E5FF] hover:bg-[#00E5FF]/80 animate-pulse-glow cursor-pointer"
              }`}
            >
              {isTransforming ? (
                <div className="w-5 h-5 border-2 border-[#00E5FF] border-t-transparent rounded-full animate-spin" />
              ) : showReport ? (
                <Sparkles className="w-5 h-5 text-emerald-300" />
              ) : (
                <ArrowRight className="w-5 h-5 text-[#112F4D] group-hover:translate-x-0.5 transition-transform" />
              )}
            </button>
            <span className="text-xs text-white/40 font-medium">
              {isTransforming
                ? "Processing..."
                : showReport
                ? "Done!"
                : "Transform"}
            </span>
          </div>

          {/* Report output */}
          <div
            className={`glass-card p-6 transition-all duration-500 ${
              showReport
                ? "opacity-100 translate-y-0"
                : "opacity-30 translate-y-2"
            }`}
          >
            <div className="flex items-center gap-2 mb-4">
              <div className="w-2 h-2 rounded-full bg-[#00E5FF]" />
              <span className="text-xs font-mono text-white/40 uppercase tracking-wider">
                AI-Generated Report
              </span>
            </div>

            {showReport ? (
              <div className="space-y-3 text-sm animate-fade-in-up">
                <div className="flex gap-3">
                  <span className="text-[#00E5FF] font-medium shrink-0 w-24">
                    Type
                  </span>
                  <span
                    className={
                      example.report.type === "Complaint"
                        ? "text-red-300"
                        : "text-emerald-300"
                    }
                  >
                    {example.report.type}
                  </span>
                </div>
                <div className="w-full h-px bg-[#175D83]/20" />
                <div className="flex gap-3">
                  <span className="text-[#00E5FF] font-medium shrink-0 w-24">
                    Summary
                  </span>
                  <span className="text-white/80">
                    {example.report.summary}
                  </span>
                </div>
                <div className="w-full h-px bg-[#175D83]/20" />
                <div>
                  <span className="text-[#00E5FF] font-medium">
                    {example.report.points.label}
                  </span>
                  <ul className="mt-2 space-y-1.5 ml-1">
                    {example.report.points.items.map((item, i) => (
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
                  <span className="text-amber-300/80">
                    {example.report.tone}
                  </span>
                </div>
                <div className="w-full h-px bg-[#175D83]/20" />
                <div className="flex gap-3">
                  <span className="text-[#00E5FF] font-medium shrink-0 w-24">
                    Route to
                  </span>
                  <span className="text-emerald-300/80">
                    {example.report.destination}
                  </span>
                </div>
              </div>
            ) : (
              <div className="h-48 flex items-center justify-center text-white/30 text-sm">
                {isTransforming ? (
                  <div className="flex flex-col items-center gap-3">
                    <div className="relative w-10 h-10">
                      <div className="absolute inset-0 rounded-full border-2 border-[#00E5FF]/20" />
                      <div className="absolute inset-0 rounded-full border-2 border-[#00E5FF] border-t-transparent animate-spin" />
                      <Sparkles className="absolute inset-0 m-auto w-4 h-4 text-[#00E5FF]" />
                    </div>
                    <span>Analyzing and structuring...</span>
                  </div>
                ) : (
                  "Click the arrow to transform"
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
