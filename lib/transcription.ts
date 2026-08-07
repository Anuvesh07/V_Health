export function isTranscriptionStreaming(finalAttribute: string | undefined): boolean {
  // Current LiveKit agent text streams can omit this legacy attribute. Treat
  // only an explicit false value as interim so completed agent replies do not
  // display a permanent streaming indicator.
  return finalAttribute === "false";
}
