// ══════════════════════════════════════════════════════════
// Video Queue — manages playback queue in chrome.storage
// ══════════════════════════════════════════════════════════

const VideoQueue = {
  async getQueue() {
    return new Promise((resolve) => {
      chrome.storage.local.get("videoQueue", (result) => {
        resolve(result.videoQueue || []);
      });
    });
  },

  async setQueue(queue) {
    return new Promise((resolve) => {
      chrome.storage.local.set({ videoQueue: queue }, resolve);
    });
  },

  async add(videoId, editConfig, title, thumbnail) {
    const queue = await this.getQueue();
    // Don't add duplicates
    if (queue.some((item) => item.videoId === videoId)) return queue;
    queue.push({
      videoId,
      type: "video",
      editConfig: editConfig || null,
      title: title || videoId,
      thumbnail: thumbnail || null,
      addedAt: Date.now(),
    });
    await this.setQueue(queue);
    return queue;
  },

  async addText(id, { title, content, respondent, survey, prompt, contentType }) {
    const queue = await this.getQueue();
    if (queue.some((item) => item.videoId === id)) return queue;
    queue.push({
      videoId: id,
      type: "text",
      title: title || "Text Response",
      textContent: content || "",
      respondent: respondent || "Anonymous",
      survey: survey || "",
      prompt: prompt || "",
      contentType: contentType || "text",
      thumbnail: null,
      addedAt: Date.now(),
    });
    await this.setQueue(queue);
    return queue;
  },

  async addAudio(id, { title, content, respondent, survey, prompt, mediaUrl }) {
    const queue = await this.getQueue();
    if (queue.some((item) => item.videoId === id)) return queue;
    queue.push({
      videoId: id,
      type: "audio",
      title: title || "Audio Response",
      textContent: content || "",
      respondent: respondent || "Anonymous",
      survey: survey || "",
      prompt: prompt || "",
      contentType: "audio",
      mediaUrl: mediaUrl || null,
      thumbnail: null,
      addedAt: Date.now(),
    });
    await this.setQueue(queue);
    return queue;
  },

  async remove(videoId) {
    let queue = await this.getQueue();
    queue = queue.filter((item) => item.videoId !== videoId);
    await this.setQueue(queue);
    return queue;
  },

  async moveUp(videoId) {
    const queue = await this.getQueue();
    const idx = queue.findIndex((item) => item.videoId === videoId);
    if (idx > 0) {
      [queue[idx - 1], queue[idx]] = [queue[idx], queue[idx - 1]];
      await this.setQueue(queue);
    }
    return queue;
  },

  async moveDown(videoId) {
    const queue = await this.getQueue();
    const idx = queue.findIndex((item) => item.videoId === videoId);
    if (idx >= 0 && idx < queue.length - 1) {
      [queue[idx], queue[idx + 1]] = [queue[idx + 1], queue[idx]];
      await this.setQueue(queue);
    }
    return queue;
  },

  async getPlayback() {
    return new Promise((resolve) => {
      chrome.storage.local.get("videoPlayback", (result) => {
        resolve(result.videoPlayback || { active: false, queueIndex: 0 });
      });
    });
  },

  async setPlayback(playback) {
    return new Promise((resolve) => {
      chrome.storage.local.set({ videoPlayback: playback }, resolve);
    });
  },

  async startPlayback() {
    const queue = await this.getQueue();
    if (queue.length === 0) return;
    // Start frozen on first frame — user must press play
    await this.setPlayback({ active: true, queueIndex: 0, playing: false });
  },

  async stopPlayback() {
    await this.setPlayback({ active: false, queueIndex: 0 });
  },

  async advancePlayback() {
    const queue = await this.getQueue();
    const playback = await this.getPlayback();
    const nextIndex = playback.queueIndex + 1;
    if (nextIndex >= queue.length) {
      // Stay on last video's last frame — don't stop
      return null;
    }
    // Next video starts frozen on first frame
    await this.setPlayback({ active: true, queueIndex: nextIndex, playing: false });
    return queue[nextIndex];
  },

  async skipBack() {
    const playback = await this.getPlayback();
    if (!playback.active) return;
    const prevIndex = Math.max(0, playback.queueIndex - 1);
    // Load previous video frozen on first frame
    await this.setPlayback({ active: true, queueIndex: prevIndex, playing: false });
  },
};
