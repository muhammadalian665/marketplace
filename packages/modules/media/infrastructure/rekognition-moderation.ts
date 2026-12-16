import { DetectModerationLabelsCommand, RekognitionClient } from "@aws-sdk/client-rekognition";
import type { ImageModerationPort, ScreeningResult } from "../application/ports.js";

export interface ModerationThresholds {
  /** At or above: PROHIBITED. */
  rejectConfidence: number;
  /** At or above (and below reject): NEEDS_REVIEW. */
  reviewConfidence: number;
}

export interface ModerationLabel {
  Name?: string;
  ParentName?: string;
  Confidence?: number;
}

/**
 * Maps provider labels to a verdict. Rekognition cannot identify child sexual abuse
 * material, so this adapter never returns SUSPECTED_CSAM; that path needs a hash-matching
 * provider once LEGAL-02 is answered (D-38).
 */
export function verdictFromLabels(labels: ModerationLabel[], t: ModerationThresholds): ScreeningResult {
  const mapped = labels.map((l) => ({ name: l.Name ?? "unknown", parent: l.ParentName || null, confidence: l.Confidence ?? 0 }));
  const top = mapped.reduce((m, l) => Math.max(m, l.confidence), 0);
  const verdict = top >= t.rejectConfidence ? "PROHIBITED" : top >= t.reviewConfidence ? "UNCERTAIN" : "SAFE";
  return { verdict, labels: mapped };
}

/** AWS Rekognition content moderation in eu-west-2 (ADR-012). */
export class RekognitionModeration implements ImageModerationPort {
  private readonly client: RekognitionClient;

  constructor(cfg: { region: string; accessKeyId: string; secretAccessKey: string }, private readonly thresholds: ModerationThresholds) {
    this.client = new RekognitionClient({ region: cfg.region, credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey } });
  }

  async screen(image: Buffer): Promise<ScreeningResult> {
    const r = await this.client.send(new DetectModerationLabelsCommand({ Image: { Bytes: image }, MinConfidence: Math.min(this.thresholds.reviewConfidence, 50) }));
    return verdictFromLabels(r.ModerationLabels ?? [], this.thresholds);
  }
}

/** Local development only: every image passes. Configuration refuses it in production. */
export class LocalModeration implements ImageModerationPort {
  async screen(): Promise<ScreeningResult> {
    return { verdict: "SAFE", labels: [] };
  }
}
