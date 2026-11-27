# Internship Work Documentation

**Internship period:** February 14 – Present  
**Purpose:** This document summarizes the projects, prototypes, tools, and systems I worked on during my internship.

---

## Bystander

**Overview:**  
Bystander is an iOS app for bystanders to capture encrypted video evidence that survives device seizure. Recordings are split into short segments, encrypted on-device with keys protected by the Secure Enclave, and streamed to S3 in real time.

Even if the phone is taken or wiped, the footage is already off the device and unrecoverable without the user's recovery code.

**Key Work / Features:**

- Built an iOS-only React Native app using the bare React Native CLI workflow.
- Implemented segmented video recording.
- Integrated native iOS modules for encryption and secure key handling.
- Used Secure Enclave protection for encryption keys.
- Designed the system so footage is uploaded in real time instead of only being stored locally.
- Connected the app to AWS backend services for storage and key management.

**Tech Stack:**

- React Native
- TypeScript
- Native iOS modules
- Swift
- Objective-C
- CryptoKit
- Secure Enclave
- AWS S3
- AWS Lambda
- AWS KMS

**Platform:**  
iOS only

---

## Calendar Modal

**Overview:**  
Calendar Modal is a drop-in scheduling widget that connects to a Google Calendar through a service account and shows real-time availability.

It replaces Google's default appointment-booking UI with a customizable, themeable modal so meetings with Jason look polished and on-brand instead of generic Google.

**Key Work / Features:**

- Built a reusable scheduling widget.
- Connected the widget to Google Calendar using service-account authentication.
- Displayed real-time calendar availability.
- Designed the modal to be themeable and brand-friendly.
- Structured the widget so it can be copied into any Next.js project.

**Tech Stack:**

- React
- TypeScript
- Tailwind CSS
- `googleapis` SDK
- Google Calendar API
- Service-account authentication
- Domain-wide delegation

---

## Compliment / Complaint Website

**Overview:**  
The Compliment / Complaint Website was an early proof-of-concept landing page for Jotto.

The idea is that anyone can record a video complaint or compliment about a business, and Jotto routes it to that business's actual support endpoint. For example, if someone had a bad meal at Chipotle, the complaint could be routed to Chipotle customer support.

The page demonstrates the AI transformation from a raw rant into a clean, structured report.

**Key Work / Features:**

- Built an early Jotto landing page concept.
- Created an interactive demo showing the transformation from raw user feedback into a polished report.
- Helped communicate the product idea clearly through UI.
- Designed the page around the complaint/compliment submission flow.

**Tech Stack:**

- Next.js 16
- App Router
- React 19
- TypeScript
- Tailwind v4
- Lucide icons

---

## Integration Portal

**Overview:**  
The Integration Portal is a web portal where Jotto users can connect their accounts to third-party tools such as Slack, Discord, Zoom, Google Drive, Jira, Confluence, and Miro.

Users click an OAuth sign-in link, authorize the integration, and a webhook is wired up. For example, every Jotto survey response can automatically post into a Slack channel.

The portal acts as a centralized OAuth and dispatch layer for outbound integrations.

**Key Work / Features:**

- Built a central portal for managing third-party integrations.
- Implemented OAuth flows for multiple services.
- Connected user authorization to webhook dispatch behavior.
- Supported integrations for workplace and collaboration tools.
- Helped create the foundation for sending Jotto survey responses to external platforms.

**Supported Integrations:**

- Slack
- Discord
- Zoom
- Google Drive
- Jira
- Confluence
- Miro

**Tech Stack:**

- Python
- Flask
- SQLAlchemy
- PostgreSQL
- Google OAuth
- Discord OAuth
- Jira OAuth
- Confluence OAuth
- Render
- Vercel

---

## Jotto Meet Extension

**Overview:**  
The Jotto Meet Extension is a Chrome extension that adds an overlay to Google Meet, Microsoft Teams, and Zoom in the browser.

The host connects their Jotto account, picks a survey, and a QR code appears on their camera feed for participants to scan and reply. Replies come back into a queue that the host can then push onto the screen as videos.

**Key Work / Features:**

- Built a Chrome extension using Manifest V3.
- Added support for Google Meet, Microsoft Teams, and Zoom in the browser.
- Created a side panel for host controls.
- Added content scripts to inject overlay behavior into meeting pages.
- Displayed QR codes on the user's camera feed.
- Connected survey selection to the meeting overlay.
- Built a queue system for participant replies.
- Included a built-in editor view for preparing submitted video replies.

**Tech Stack:**

- Vanilla JavaScript
- Chrome Extension Manifest V3
- Side Panel API
- Content scripts
- Built-in extension editor view

---

## Jotto Video Editor

**Overview:**  
The Jotto Video Editor is a browser-based video editor that pairs with the Jotto Meet Extension.

It allows a host to trim and clean up participant-submitted replies before queuing them for on-screen playback. It supports trim, multi-cut, intro/outro clips, and watermarking with client-side background removal.

**Key Work / Features:**

- Built a browser-based video editing interface.
- Added trimming support.
- Added multi-cut editing.
- Supported intro and outro clips.
- Added watermarking.
- Integrated client-side background removal for watermark cutouts.
- Connected the editor workflow to the Meet Extension reply queue.
- Used server-side FFmpeg rendering through a Next.js API route.

**Tech Stack:**

- Next.js 16
- React 19
- TypeScript
- Tailwind v4
- Next.js API routes
- Server-side FFmpeg
- `@imgly/background-removal`
- ONNX in-browser background removal

---

## Zoom Overlay App

**Overview:**  
The Zoom Overlay App is a native Zoom App that ports the Chrome extension's QR-overlay feature into Zoom itself for users who do not run Zoom in a browser.

It uses Zoom's Layers API and Camera Mode to draw a QR code directly onto the user's outgoing video feed. A sidebar allows the user to configure the URL, position, size, and opacity.

The app is currently blocked on the video-reply queue feature because the Zoom Apps SDK only supports image overlays on the camera, not video overlays.

**Key Work / Features:**

- Built a native Zoom App prototype.
- Used Zoom's Layers API to draw overlays onto the outgoing camera feed.
- Added QR code generation.
- Added a sidebar for configuring overlay settings.
- Supported URL, position, size, and opacity controls.
- Investigated SDK limitations around video overlays.
- Identified that video-reply queue playback is blocked by current Zoom Apps SDK limitations.

**Tech Stack:**

- Vite
- Vanilla JavaScript
- Express
- Zoom Apps SDK
- `@zoom/appssdk`
- `qrcode`
- ngrok

**Current Status:**  
QR image overlays work. Video reply queue overlays are blocked because Zoom Apps SDK camera overlays currently support images, not video.

---

## Webhooks Bench

**Path:** `/webhooks`

**Overview:**  
Webhooks Bench is a small Python sandbox used while wiring up the Integration Portal's Google Drive and Calendar handlers.

It holds Google OAuth credentials and a test harness for webhook-related development.

**Key Work / Features:**

- Created a lightweight sandbox for testing OAuth and webhook behavior.
- Used it while developing Google Drive and Calendar integration handlers.
- Helped validate credentials and handler behavior before connecting everything into the main Integration Portal.

**Tech Stack:**

- Python
- Google OAuth
- Google Drive API
- Google Calendar API

---

## zoom-apps

**Overview:**  
`zoom-apps` was an earlier React + Vite scratch version of the Zoom Overlay App.

It was later rewritten against the Zoom Layers API, so this project mainly represents the iteration and experimentation stage of the Zoom overlay work.

**Key Work / Features:**

- Explored an earlier version of the Zoom App architecture.
- Tested React + Vite as the frontend approach.
- Helped inform the later rewrite using the Layers API.

**Tech Stack:**

- React
- Vite
- Zoom Apps SDK

**Note:**  
This project may be skipped in the final writeup unless mentioning iteration or early prototyping work.

---

# Summary of Major Contributions

During the internship, I worked across mobile, web, browser extension, video processing, OAuth integrations, and meeting platform overlays.

My work included:

- Building an encrypted iOS evidence-recording app.
- Creating reusable scheduling UI connected to Google Calendar.
- Prototyping Jotto's compliment/complaint landing page.
- Building an OAuth-based integration portal.
- Developing a Chrome extension for live meeting overlays.
- Building a browser-based video editor for participant replies.
- Creating a native Zoom App for QR overlays.
- Testing webhook and OAuth flows in a Python sandbox.
- Iterating through multiple technical approaches before settling on final implementations.

The main technologies I worked with included React, Next.js, TypeScript, Tailwind, Python, Flask, PostgreSQL, React Native, Swift, Objective-C, AWS, Chrome Extensions, Zoom Apps SDK, FFmpeg, and Google APIs.
