import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export class R2Storage {
  private client: S3Client;
  private bucket: string;

  constructor() {
    this.bucket = process.env.R2_BUCKET_NAME || "jotto-videos";
    this.client = new S3Client({
      region: "auto",
      endpoint: process.env.R2_ENDPOINT,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID || "",
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || "",
      },
    });
  }

  async uploadChunk(
    sessionId: string,
    contactId: string,
    chunkIndex: number,
    data: Buffer
  ): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: `sessions/${sessionId}/contacts/${contactId}/chunk_${chunkIndex}`,
        Body: data,
        ContentType: "application/octet-stream",
      })
    );
  }

  async getChunkUrl(
    sessionId: string,
    contactId: string,
    chunkIndex: number
  ): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: `sessions/${sessionId}/contacts/${contactId}/chunk_${chunkIndex}`,
    });
    return getSignedUrl(this.client, command, { expiresIn: 3600 });
  }

  async deleteSession(sessionId: string): Promise<void> {
    const prefix = `sessions/${sessionId}/`;
    let continuationToken: string | undefined;

    do {
      const response = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix,
          ContinuationToken: continuationToken,
        })
      );

      if (response.Contents) {
        await Promise.all(
          response.Contents.map((obj) =>
            this.client.send(
              new DeleteObjectCommand({
                Bucket: this.bucket,
                Key: obj.Key,
              })
            )
          )
        );
      }

      continuationToken = response.IsTruncated
        ? response.NextContinuationToken
        : undefined;
    } while (continuationToken);
  }
}
