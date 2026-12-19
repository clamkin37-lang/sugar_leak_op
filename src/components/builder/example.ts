/**
 * The tiny example case from CONTENT_GUIDE.md, so a new writer can see how a
 * finished case is put together. It is not one of the game's cases and holds
 * no real answers.
 */
export const EXAMPLE_CASE: Record<string, unknown> = {
  id: "tiny-example",
  title: "The Empty Gumdrop Jar",
  tier: "quick",
  briefing: "The gumdrop jar on the front desk was full at noon. By 1:00 PM it was empty.",
  draft: true,
  files: [
    {
      id: "CHAT_FRONTDESK_01",
      type: "chat",
      title: "Front desk chat",
      timestamp: "Dec 18, 1:05 PM",
      locked: false,
      unlockKeywords: [],
      channel: "#front-desk",
      messages: [
        { author: "Penny Praline", time: "1:02 PM", text: "Jar is empty again. [[Chef Mint]], was that you?" },
        {
          author: "Chef Mint",
          time: "1:05 PM",
          text: "{{c1|I have been in the kitchen since noon.}} Check [[CAM 02]] if you do not believe me.",
        },
      ],
    },
    {
      id: "CCTV_DESK_02",
      type: "cctv",
      title: "Front desk camera",
      timestamp: "Dec 18, 12:40 PM",
      locked: true,
      unlockKeywords: ["CAM 02"],
      watermark: "CONFIDENTIAL / STICKY FINGERS ONLY",
      camera: "CAM 02 FRONT DESK",
      image: "/evidence/cctv-desk-02.jpg",
      caption:
        "12:40 PM. {{c2|A chef in a green apron stands at the front desk with one hand in the jar.}} The name on the apron reads [REDACTED:r1].",
    },
  ],
  hints: ["Someone told you where to look.", "The camera has a name. Search it."],
  accusation: {
    questions: [{ id: "who", prompt: "Who emptied the jar?", options: ["Chef Mint", "Penny Praline", "Lord Truffle"] }],
  },
  solution: {
    contradictions: [
      { claims: ["c1", "c2"], required: true, note: "He said kitchen. The camera shows the front desk." },
    ],
    redactions: { r1: ["Chef Mint"] },
    accusation: { who: "Chef Mint" },
    explanation: "Chef Mint left the kitchen at 12:40 PM and helped himself.",
  },
  closing: "Case closed. The jar gets a lid.",
};
