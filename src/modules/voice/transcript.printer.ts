import type { TranscriptEvent } from './voice.types.js';

/**
 * Renders a single call's transcript to the terminal in real time:
 * partial deltas overwrite the current line as the customer speaks,
 * and the line is "frozen" once OpenAI reports the utterance as final.
 *
 *   Customer: Hello
 *   Customer: I need AC repair
 */
export class TranscriptPrinter {
  private partialLength = 0;

  constructor(private readonly callSid: string) {}

  handle(event: TranscriptEvent): void {
    if (event.kind === 'partial') {
      this.writePartial(event.text);
    } else {
      this.writeFinal(event.text);
    }
  }

  private writePartial(textSoFar: string): void {
    const line = `Customer [${this.callSid}]: ${textSoFar}`;
    process.stdout.write(`\r${' '.repeat(this.partialLength)}\r${line}`);
    this.partialLength = line.length;
  }

  private writeFinal(text: string): void {
    const line = `Customer [${this.callSid}]: ${text}`;
    process.stdout.write(`\r${' '.repeat(this.partialLength)}\r${line}\n`);
    this.partialLength = 0;
  }
}
