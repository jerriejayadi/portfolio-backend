import { Injectable } from '@nestjs/common';

export interface GoogleProfile {
  sub: string;
  email: string;
  name?: string;
}

@Injectable()
export class GoogleVerifierService {
  // Real implementation added in Task 4.
  verify(_idToken: string): Promise<GoogleProfile> {
    throw new Error('not implemented');
  }
}
