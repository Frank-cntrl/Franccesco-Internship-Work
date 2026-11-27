// video-queue.js
// Queue management API — ported from Chrome extension lib/video-queue.js
// Uses storage shim instead of chrome.storage.local

import { storage } from "./storage-shim.js";

function getQueue() {
  return new Promise((resolve) => {
    storage.get("videoQueue", (result) => {
      resolve(result.videoQueue || []);
    });
  });
}

function setQueue(queue) {
  return new Promise((resolve) => {
    storage.set({ videoQueue: queue }, resolve);
  });
}

function getPlayback() {
  return new Promise((resolve) => {
    storage.get("videoPlayback", (result) => {
      resolve(result.videoPlayback || { active: false, queueIndex: 0, playing: false });
    });
  });
}

function setPlayback(state) {
  return new Promise((resolve) => {
    storage.set({ videoPlayback: state }, resolve);
  });
}

async function add(videoId, editConfig, title, thumbnail) {
  const queue = await getQueue();
  if (queue.find((item) => item.videoId === videoId)) return;
  queue.push({ videoId, type: "video", editConfig, title, thumbnail, addedAt: Date.now() });
  await setQueue(queue);
}

async function addText(id, opts) {
  const queue = await getQueue();
  if (queue.find((item) => item.videoId === id)) return;
  queue.push({
    videoId: id, type: "text",
    title: opts.title, textContent: opts.content,
    respondent: opts.respondent, survey: opts.survey,
    prompt: opts.prompt, contentType: opts.contentType || "text",
    addedAt: Date.now(),
  });
  await setQueue(queue);
}

async function addAudio(id, opts) {
  const queue = await getQueue();
  if (queue.find((item) => item.videoId === id)) return;
  queue.push({
    videoId: id, type: "audio",
    title: opts.title, textContent: opts.content,
    respondent: opts.respondent, survey: opts.survey,
    prompt: opts.prompt, contentType: "audio",
    mediaUrl: opts.mediaUrl,
    addedAt: Date.now(),
  });
  await setQueue(queue);
}

async function remove(videoId) {
  const queue = await getQueue();
  await setQueue(queue.filter((item) => item.videoId !== videoId));
}

async function moveUp(videoId) {
  const queue = await getQueue();
  const idx = queue.findIndex((item) => item.videoId === videoId);
  if (idx > 0) { [queue[idx - 1], queue[idx]] = [queue[idx], queue[idx - 1]]; }
  await setQueue(queue);
}

async function moveDown(videoId) {
  const queue = await getQueue();
  const idx = queue.findIndex((item) => item.videoId === videoId);
  if (idx >= 0 && idx < queue.length - 1) { [queue[idx], queue[idx + 1]] = [queue[idx + 1], queue[idx]]; }
  await setQueue(queue);
}

async function startPlayback() {
  await setPlayback({ active: true, queueIndex: 0, playing: false });
}

async function stopPlayback() {
  await setPlayback({ active: false, queueIndex: 0, playing: false });
}

async function advancePlayback() {
  const playback = await getPlayback();
  const queue = await getQueue();
  if (!playback.active) return null;
  const next = playback.queueIndex + 1;
  if (next >= queue.length) return null;
  const newState = { active: true, queueIndex: next, playing: false };
  await setPlayback(newState);
  return newState;
}

async function skipBack() {
  const playback = await getPlayback();
  if (!playback.active || playback.queueIndex <= 0) return;
  await setPlayback({ active: true, queueIndex: playback.queueIndex - 1, playing: false });
}

export const VideoQueue = {
  getQueue, setQueue, getPlayback, setPlayback,
  add, addText, addAudio, remove, moveUp, moveDown,
  startPlayback, stopPlayback, advancePlayback, skipBack,
};
