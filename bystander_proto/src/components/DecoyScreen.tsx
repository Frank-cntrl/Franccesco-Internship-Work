"use client";

import { useState } from "react";

export function DecoyScreen() {
  const [display, setDisplay] = useState("0");

  const handleButton = (value: string) => {
    if (value === "C") {
      setDisplay("0");
    } else if (value === "=") {
      try {
        setDisplay(String(eval(display)));
      } catch {
        setDisplay("Error");
      }
    } else {
      setDisplay(display === "0" ? value : display + value);
    }
  };

  const buttons = ["7", "8", "9", "/", "4", "5", "6", "*", "1", "2", "3", "-", "C", "0", "=", "+"];

  return (
    <div className="min-h-screen bg-gray-900 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-xs">
        <div className="bg-gray-800 text-white text-right text-3xl p-4 rounded-t-lg font-mono">
          {display}
        </div>
        <div className="grid grid-cols-4 gap-1">
          {buttons.map((btn) => (
            <button
              key={btn}
              onClick={() => handleButton(btn)}
              className="bg-gray-700 text-white text-xl p-4 hover:bg-gray-600 transition-colors"
            >
              {btn}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
