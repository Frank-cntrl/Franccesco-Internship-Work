"use client";

import { MessageSquare } from "lucide-react";

export default function Footer() {
  return (
    <footer className="border-t border-[#175D83]/30 py-12">
      <div className="max-w-7xl mx-auto px-6">
        <div className="flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-[#00E5FF] flex items-center justify-center">
              <MessageSquare className="w-3.5 h-3.5 text-[#112F4D]" />
            </div>
            <span className="text-sm font-semibold text-white">Jotto</span>
            <span className="text-xs text-white/40 ml-1">
              Concept Demo
            </span>
          </div>

          <div className="flex items-center gap-6 text-sm text-white/50">
            <a href="#" className="hover:text-[#00E5FF] transition-colors">
              About
            </a>
            <a href="#" className="hover:text-[#00E5FF] transition-colors">
              Contact
            </a>
            <a href="#" className="hover:text-[#00E5FF] transition-colors">
              Twitter
            </a>
            <a href="#" className="hover:text-[#00E5FF] transition-colors">
              LinkedIn
            </a>
          </div>

          <p className="text-xs text-white/30">
            &copy; {new Date().getFullYear()} Jotto. All rights reserved.
          </p>
        </div>
      </div>
    </footer>
  );
}
