import { BadRequestException } from '@nestjs/common';

const MB = 1024 * 1024;

export const IMAGE_UPLOAD_LIMIT = { fileSize: 10 * MB };
export const DOCUMENT_UPLOAD_LIMIT = { fileSize: 20 * MB };

export function assertImage(file: Express.Multer.File | undefined, field = 'file'): Express.Multer.File {
  if (!file) throw new BadRequestException(`${field} is required`);
  if (!file.mimetype?.startsWith('image/')) throw new BadRequestException(`${field} must be an image`);
  return file;
}

const ATTACHMENT_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'zip', 'rar'];

export function assertAttachment(file: Express.Multer.File | undefined, field = 'file'): Express.Multer.File {
  if (!file) throw new BadRequestException(`${field} is required`);
  const ext = file.originalname.split('.').pop()?.toLowerCase() ?? '';
  if (!ATTACHMENT_EXTENSIONS.includes(ext)) {
    throw new BadRequestException(`Allowed file types: ${ATTACHMENT_EXTENSIONS.join(', ')}`);
  }
  return file;
}

export function assertFile(file: Express.Multer.File | undefined, field = 'file'): Express.Multer.File {
  if (!file) throw new BadRequestException(`${field} is required`);
  return file;
}
