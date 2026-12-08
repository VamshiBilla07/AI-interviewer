import { MAX_FILE, HttpError } from './resume.mjs';

export async function createStorage(env) {
  const configured = Boolean(env.DO_SPACES_ACCESS_KEY_ID || env.DO_SPACES_SECRET_ACCESS_KEY);
  if (!configured && env.RESUME_STORAGE !== 'spaces') {
    return {
      upload: record => ({ url: '/api/uploads/' + record.id, method: 'PUT' }),
      async receive(record) {
        if (!record.bytes) throw new HttpError(409, 'Upload the file before processing it.');
        return record.bytes;
      },
      async remove(record) { delete record.bytes; },
      local: true,
    };
  }

  const accessKeyId = env.DO_SPACES_ACCESS_KEY_ID;
  const secretAccessKey = env.DO_SPACES_SECRET_ACCESS_KEY || env.DO_SPACES_API_KEY;
  const origin = /^https:\/\/([a-z0-9][a-z0-9.-]*)\.([a-z0-9]+)\.digitaloceanspaces\.com\/?$/.exec(env.DO_SPACES_ORIGIN_URL || '');
  if (!origin || !accessKeyId || !secretAccessKey) {
    throw new Error('Spaces requires DO_SPACES_ORIGIN_URL, DO_SPACES_ACCESS_KEY_ID, and DO_SPACES_SECRET_ACCESS_KEY.');
  }

  const [, Bucket, region] = origin;
  const [{ S3Client, GetObjectCommand, DeleteObjectCommand }, { createPresignedPost }] = await Promise.all([
    import('@aws-sdk/client-s3'), import('@aws-sdk/s3-presigned-post'),
  ]);
  const client = new S3Client({
    endpoint: 'https://' + region + '.digitaloceanspaces.com',
    region: 'us-east-1',
    credentials: { accessKeyId, secretAccessKey },
    requestChecksumCalculation: 'WHEN_REQUIRED',
  });
  const key = record => 'temporary-resumes/' + record.id + '.' + record.extension;

  return {
    async upload(record) {
      const { url, fields } = await createPresignedPost(client, {
        Bucket, Key: key(record), Expires: 300,
        Fields: { 'Content-Type': record.type },
        Conditions: [['content-length-range', 1, MAX_FILE], ['eq', '$Content-Type', record.type]],
      });
      return { url, method: 'POST', fields };
    },
    async receive(record) {
      try {
        const result = await client.send(new GetObjectCommand({ Bucket, Key: key(record) }));
        if (result.ContentLength !== record.size) {
          result.Body.destroy();
          throw new HttpError(422, 'The uploaded file size does not match.');
        }
        return Buffer.from(await result.Body.transformToByteArray());
      } catch (error) {
        if (error.name === 'NoSuchKey') throw new HttpError(409, 'Upload the file before processing it.');
        throw error;
      }
    },
    async remove(record) {
      await client.send(new DeleteObjectCommand({ Bucket, Key: key(record) }));
    },
    local: false,
  };
}
