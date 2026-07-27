import { UnauthorizedException } from '@nestjs/common';
import { GoogleVerifierService } from './google-verifier.service';

describe('GoogleVerifierService', () => {
  function make(payload: unknown, throws = false) {
    const service = new GoogleVerifierService({
      getOrThrow: () => 'client-id',
    } as never);
    // @ts-expect-error override the private client for the test
    service.client = {
      verifyIdToken: throws
        ? jest.fn().mockRejectedValue(new Error('bad'))
        : jest.fn().mockResolvedValue({ getPayload: () => payload }),
    };
    return service;
  }

  it('returns sub/email/name for a valid token', async () => {
    const service = make({
      sub: 'g1',
      email: 'a@b.c',
      name: 'A',
      email_verified: true,
    });
    await expect(service.verify('t')).resolves.toEqual({
      sub: 'g1',
      email: 'a@b.c',
      name: 'A',
    });
  });

  it('throws when verification fails', async () => {
    const service = make(null, true);
    await expect(service.verify('t')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('throws when the payload lacks sub/email', async () => {
    const service = make({ sub: 'g1', email_verified: true });
    await expect(service.verify('t')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('throws when the Google email is not verified', async () => {
    const service = make({ sub: 'g1', email: 'a@b.c', email_verified: false });
    await expect(service.verify('t')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
