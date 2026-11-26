import { randomUUID } from 'crypto';
import { extname, basename } from 'path';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

@Injectable()
export class StorageService {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly publicBase: string;
  private readonly presignTtlSeconds: number;

  constructor(private readonly configService: ConfigService) {
    const accountId = this.configService.getOrThrow<string>('R2_ACCOUNT_ID');
    this.bucket = this.configService.getOrThrow<string>('R2_BUCKET');
    this.publicBase = this.configService
      .getOrThrow<string>('R2_PUBLIC_URL')
      .replace(/\/+$/, '');
    this.presignTtlSeconds = Number(
      this.configService.getOrThrow('R2_PRESIGN_TTL_SECONDS'),
    );
    this.client = new S3Client({
      region: 'auto',
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: this.configService.getOrThrow<string>('R2_ACCESS_KEY_ID'),
        secretAccessKey: this.configService.getOrThrow<string>(
          'R2_SECRET_ACCESS_KEY',
        ),
      },
    });
  }

  buildKey(filename: string, prefix = 'uploads'): string {
    const ext = extname(filename).toLowerCase();
    const stem = basename(filename, extname(filename))
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    return `${prefix}/${randomUUID()}-${stem}${ext}`;
  }

  getUploadUrl(
    key: string,
    contentType: string,
    contentLength?: number,
  ): Promise<string> {
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: contentType,
      ...(contentLength !== undefined ? { ContentLength: contentLength } : {}),
    });
    // A signed content-length makes R2 reject a body of any other size.
    const signed = ['content-type'];
    if (contentLength !== undefined) signed.push('content-length');
    return getSignedUrl(this.client, command, {
      expiresIn: this.presignTtlSeconds,
      signableHeaders: new Set(signed),
    });
  }

  publicUrl(key: string): string {
    return `${this.publicBase}/${key}`;
  }

  async delete(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
    );
  }

  /** Size in bytes of an uploaded object, or null when it doesn't exist. */
  async headSize(key: string): Promise<number | null> {
    try {
      const head = await this.client.send(
        new HeadObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      return head.ContentLength ?? null;
    } catch (error) {
      const e = error as {
        name?: string;
        $metadata?: { httpStatusCode?: number };
      };
      if (e.name === 'NotFound' || e.$metadata?.httpStatusCode === 404) {
        return null;
      }
      throw error;
    }
  }
}
