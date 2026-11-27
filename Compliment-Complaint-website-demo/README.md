# Jotto — Turn Raw Feedback Into Actionable Reports

Jotto is an AI-powered platform that transforms unstructured customer feedback — complaints or compliments submitted via video, audio, or text — into clear, concise, professional reports.

This repository contains the **concept demo and landing page**, built to showcase the core idea and the AI transformation experience.

## The Problem

Customer feedback is messy. People rant, ramble, or express emotions in unstructured ways. Businesses receive this raw input and spend valuable time deciphering what the actual issue or praise is about.

## The Solution

Jotto acts as the bridge between raw human expression and actionable business intelligence:

1. **Submit** — A user opens Jotto and submits a complaint or compliment
2. **Capture** — Input can be video, audio, or plain text
3. **Process** — AI analyzes the submission, extracting key points, tone, and context
4. **Report** — A structured, professional report is generated and ready for the right team

## Demo

The site includes an **interactive demo** where you can see the transformation in action — toggle between a complaint and a compliment example, click transform, and watch the raw input become a clean report.

## Tech Stack

- **Framework:** Next.js 16 (App Router)
- **Language:** TypeScript
- **Styling:** Tailwind CSS v4
- **Icons:** Lucide React
- **Fonts:** System fonts (Segoe UI / system-ui)

## Getting Started

### Prerequisites

- Node.js 18+
- npm

### Installation

```bash
# Clone the repository
git clone https://github.com/your-username/jotto-demo.git
cd jotto-demo

# Install dependencies
npm install

# Start the development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### Build for Production

```bash
npm run build
npm start
```

## Project Structure

```
src/
├── app/
│   ├── globals.css             # Global styles, animations, glass card utilities
│   ├── layout.tsx              # Root layout with metadata
│   └── page.tsx                # Main page composing all sections
├── components/
│   ├── Navbar.tsx              # Fixed navigation with scroll effect & mobile menu
│   ├── Hero.tsx                # Hero section with headline, CTAs, mock preview
│   ├── HowItWorks.tsx          # 4-step process flow
│   ├── DemoTransformation.tsx  # Interactive complaint/compliment demo
│   ├── InputTypes.tsx          # Video, audio, text input cards
│   ├── Benefits.tsx            # Why it matters — benefit cards
│   ├── FutureVision.tsx        # Planned future features (roadmap)
│   └── Footer.tsx              # Footer with placeholder links
└── data/
    └── demos.ts                # Mock complaint & compliment examples
```

## Current Status

This is a **proof-of-concept landing page** — not the production application. It demonstrates the core concept with mock data and no backend.

### What's Included

- Polished dark-themed landing page
- Interactive AI transformation demo
- Responsive design (mobile + desktop)
- Complaint and compliment example flows

### Future Plans

- Smart routing to the correct company/department
- Automated handling and workflow triggers
- Business dashboards and analytics
- Real AI processing integration
- Video and audio submission support
- User authentication and submission history

## License

All rights reserved.
