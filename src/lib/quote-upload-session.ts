export class QuoteUploadSession {
  private nextSessionId = 0;
  private activeSessionId: number | null = null;
  private uploadingCount = 0;
  private readonly onCountChange: (count: number) => void;

  constructor(onCountChange: (count: number) => void) {
    this.onCountChange = onCountChange;
  }

  startSession(): number {
    this.nextSessionId += 1;
    this.activeSessionId = this.nextSessionId;
    this.uploadingCount = 0;
    this.onCountChange(this.uploadingCount);
    return this.activeSessionId;
  }

  closeSession(sessionId: number): boolean {
    if (!this.isCurrent(sessionId)) return false;

    this.activeSessionId = null;
    this.uploadingCount = 0;
    this.onCountChange(this.uploadingCount);
    return true;
  }

  closeCurrentSession(): void {
    if (this.activeSessionId !== null) {
      this.closeSession(this.activeSessionId);
    } else {
      this.uploadingCount = 0;
      this.onCountChange(this.uploadingCount);
    }
  }

  getCurrentSessionId(): number | null {
    return this.activeSessionId;
  }

  isCurrent(sessionId: number): boolean {
    return this.activeSessionId === sessionId;
  }

  getUploadingCount(sessionId: number): number | null {
    return this.isCurrent(sessionId) ? this.uploadingCount : null;
  }

  beginUploads(sessionId: number, count: number): number | null {
    if (!this.isCurrent(sessionId)) return null;

    this.uploadingCount += count;
    this.onCountChange(this.uploadingCount);
    return this.uploadingCount;
  }

  finishUpload(sessionId: number): number | null {
    if (!this.isCurrent(sessionId)) return null;

    this.uploadingCount = Math.max(0, this.uploadingCount - 1);
    this.onCountChange(this.uploadingCount);
    return this.uploadingCount;
  }

  async runUpload<T>(
    sessionId: number,
    upload: () => Promise<T>,
    onSuccess: (result: T) => void,
    onFailure: (error: unknown) => void,
  ): Promise<void> {
    if (!this.isCurrent(sessionId)) return;

    try {
      try {
        const result = await upload();
        this.runIfCurrent(sessionId, () => onSuccess(result));
      } catch (error: unknown) {
        this.runIfCurrent(sessionId, () => onFailure(error));
      }
    } finally {
      this.finishUpload(sessionId);
    }
  }

  runIfCurrent(sessionId: number, action: () => void): boolean {
    if (!this.isCurrent(sessionId)) return false;

    action();
    return true;
  }
}
