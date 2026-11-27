"use client";

import { Rocket, Building2, BarChart3, MessageCircle } from "lucide-react";

const features = [
  {
    icon: Building2,
    title: "Smart Company Routing",
    description:
      "Reports automatically sent to the correct company, department, or branch based on context.",
  },
  {
    icon: Rocket,
    title: "Automated Handling",
    description:
      "Trigger workflows, alerts, and follow-ups without manual intervention.",
  },
  {
    icon: BarChart3,
    title: "Business Dashboards",
    description:
      "Companies get analytics on feedback trends, sentiment, and recurring issues.",
  },
  {
    icon: MessageCircle,
    title: "Customer Communication",
    description:
      "Automated responses and resolution tracking to close the loop with customers.",
  },
];

export default function FutureVision() {
  return (
    <section id="vision" className="py-24 relative">
      <div className="max-w-7xl mx-auto px-6">
        <div className="text-center mb-4">
          <span className="inline-block text-xs px-3 py-1.5 rounded-full bg-[#00E5FF]/10 text-[#00E5FF] border border-[#00E5FF]/20 font-medium mb-4">
            Future Roadmap
          </span>
          <h2 className="text-3xl sm:text-4xl font-bold mb-4 text-white">
            Where We&apos;re <span className="gradient-text">Headed</span>
          </h2>
          <p className="text-white/60 max-w-2xl mx-auto">
            These features are planned for future versions. The current demo
            focuses on the core AI transformation.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 gap-6 max-w-4xl mx-auto mt-12">
          {features.map((f, i) => (
            <div
              key={i}
              className="glass-card p-6 transition-all duration-300 hover:border-[#00E5FF]/30"
              style={{ borderStyle: "dashed" }}
            >
              <div className="flex items-start gap-4">
                <div className="w-10 h-10 rounded-lg bg-[#00E5FF]/10 border border-[#00E5FF]/20 flex items-center justify-center shrink-0">
                  <f.icon className="w-5 h-5 text-[#00E5FF]" />
                </div>
                <div>
                  <h3 className="text-base font-semibold mb-1 text-white">{f.title}</h3>
                  <p className="text-sm text-white/60 leading-relaxed">
                    {f.description}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
