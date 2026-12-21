import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, verifyAuthToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { uploadImageToCloudinary, deleteCloudinaryImages } from '@/lib/cloudinary';

const MAX_FILE_BYTES = 8 * 1024 * 1024; // 8 MB

export async function POST(req: NextRequest) {
  try {
    const token = req.cookies.get(COOKIE_NAME)?.value;
    if (!token) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const payload = await verifyAuthToken(token);
    if (!payload?.userId || (payload.role !== 'OWNER' && payload.role !== 'ADMIN')) {
      return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
    }
    const dbUser = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { isBlocked: true },
    });
    if (!dbUser || dbUser.isBlocked) {
      return NextResponse.json({ success: false, message: 'Account is blocked or invalid.' }, { status: 403 });
    }

    const contentType = req.headers.get('content-type') || '';

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const file = formData.get('file');
      if (!file || !(file instanceof Blob)) {
        return NextResponse.json(
          { success: false, message: 'No image file provided.' },
          { status: 400 }
        );
      }

      if (file.type && !file.type.startsWith('image/')) {
        return NextResponse.json(
          { success: false, message: 'Only image files are allowed.' },
          { status: 400 }
        );
      }

      if (file.size > MAX_FILE_BYTES) {
        return NextResponse.json(
          { success: false, message: 'Image size must be 8 MB or less.' },
          { status: 400 }
        );
      }

      const uploaded = await uploadImageToCloudinary(file);
      return NextResponse.json({
        success: true,
        url: uploaded.url,
        publicId: uploaded.publicId,
      });
    }

    const body = await req.json().catch(() => null);
    const dataUrl = body?.dataUrl;
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      return NextResponse.json(
        { success: false, message: 'Invalid image payload.' },
        { status: 400 }
      );
    }

    const base64Part = dataUrl.split(',')[1] || '';
    const estimatedBytes = Math.ceil((base64Part.length * 3) / 4);
    if (estimatedBytes > MAX_FILE_BYTES) {
      return NextResponse.json(
        { success: false, message: 'Image size must be 8 MB or less.' },
        { status: 400 }
      );
    }

    const uploaded = await uploadImageToCloudinary(dataUrl);
    return NextResponse.json({
      success: true,
      url: uploaded.url,
      publicId: uploaded.publicId,
    });
  } catch (error: any) {
    console.error('Error in POST /api/upload:', error);
    return NextResponse.json(
      { success: false, message: error?.message || 'Failed to upload image' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const token = req.cookies.get(COOKIE_NAME)?.value;
    if (!token) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const payload = await verifyAuthToken(token);
    if (!payload?.userId || (payload.role !== 'OWNER' && payload.role !== 'ADMIN')) {
      return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
    }
    const dbUser = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { isBlocked: true },
    });
    if (!dbUser || dbUser.isBlocked) {
      return NextResponse.json({ success: false, message: 'Account is blocked or invalid.' }, { status: 403 });
    }

    const body = await req.json().catch(() => null);
    const urls: string[] = [];
    if (typeof body?.url === 'string') urls.push(body.url);
    if (Array.isArray(body?.urls)) {
      for (const u of body.urls) {
        if (typeof u === 'string') urls.push(u);
      }
    }

    if (urls.length === 0) {
      return NextResponse.json(
        { success: false, message: 'No image URLs provided.' },
        { status: 400 }
      );
    }

    await deleteCloudinaryImages(urls);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error in DELETE /api/upload:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to delete image(s)' },
      { status: 500 }
    );
  }
}
