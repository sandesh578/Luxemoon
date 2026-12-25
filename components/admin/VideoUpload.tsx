'use client';

import React, { useState, useCallback, useEffect } from 'react';
import { useDropzone } from 'react-dropzone';
import { Video, Link as LinkIcon, Upload, X, Loader2, AlertTriangle } from 'lucide-react';
import { getUploadLimits, type UploadContext } from '@/lib/upload-config';
import {
  inspectVideoFileForUpload,
  type ValidatedVideoMetadata,
} from '@/lib/video-file-validation';

export interface UploadedVideoItem {
  url: string;
  titleSuggested: string;
  metadata?: ValidatedVideoMetadata;
}

interface VideoUploadProps {
  videoUrl: string;
  onChange: (url: string, metadata?: ValidatedVideoMetadata) => void;
  onBulkUploads?: (items: UploadedVideoItem[]) => void;
  onBulkUrls?: (urls: string[]) => void;
  multiple?: boolean;
  context?: Extract<UploadContext, 'videos' | 'products'>;
  excludeShoppableVideoId?: string;
}

function getVideoEmbed(url: string): string | null {
  const ytMatch = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]+)/);
  if (ytMatch) return `https://www.youtube.com/embed/${ytMatch[1]}`;

  const vimeoMatch = url.match(/vimeo\.com\/(\d+)/);
  if (vimeoMatch) return `https://player.vimeo.com/video/${vimeoMatch[1]}`;

  return null;
}

function isValidVideoUrl(url: string): boolean {
  if (!url) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function VideoUpload({
  videoUrl,
  onChange,
  onBulkUploads,
  onBulkUrls,
  multiple = false,
  context = 'videos',
  excludeShoppableVideoId,
}: VideoUploadProps) {
  const limits = getUploadLimits();
  const hasEmbedUrl = Boolean(videoUrl && getVideoEmbed(videoUrl));
  const [mode, setMode] = useState<'upload' | 'url'>(hasEmbedUrl ? 'url' : 'upload');
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<number>(0);
  const [error, setError] = useState('');
  const [aspectWarning, setAspectWarning] = useState('');
  const [urlInput, setUrlInput] = useState(videoUrl || '');

  useEffect(() => {
    setUrlInput(videoUrl || '');
  }, [videoUrl]);

  const uploadToCloudinaryWithProgress = (
    url: string,
    formData: FormData,
    onFileProgress: (ratio: number) => void
  ): Promise<string> =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', url, true);
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          onFileProgress(event.loaded / event.total);
        }
      };
      xhr.onload = () => {
        try {
          const json = JSON.parse(xhr.responseText || '{}');
          if (xhr.status >= 200 && xhr.status < 300 && json?.secure_url) {
            resolve(json.secure_url);
          } else {
            reject(new Error(json?.error?.message || `Upload failed (HTTP ${xhr.status})`));
          }
        } catch {
          reject(new Error(`Upload failed (HTTP ${xhr.status})`));
        }
      };
      xhr.onerror = () => reject(new Error('Network error while uploading video'));
      xhr.send(formData);
    });

  const onDrop = useCallback(
    async (acceptedFiles: File[]) => {
      if (!acceptedFiles.length) return;
      setError('');
      setAspectWarning('');
      setUploading(true);
      setProgress(2);

      try {
        // Pre-validate every file's actual binary header, codec, duration, and resolution
        const validatedFiles: Array<{ file: File; meta: ValidatedVideoMetadata }> = [];
        for (const file of acceptedFiles) {
          const meta = await inspectVideoFileForUpload(file);
          if (!meta.isPortrait) {
            setAspectWarning(
              `Note: "${file.name}" is ${meta.width}x${meta.height}. Vertical 9:16 portrait videos render best on storefront cards.`
            );
          }
          validatedFiles.push({ file, meta });
        }

        const sigRes = await fetch('/api/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ context, assetType: 'video' }),
        });

        if (!sigRes.ok) {
          const errData = await sigRes.json().catch(() => ({}));
          throw new Error(errData?.error || 'Failed to obtain secure upload signature');
        }

        const {
          signature,
          timestamp,
          apiKey,
          cloudName,
          folder,
          resourceType,
          allowedFormats,
          maxFileSize,
        } = await sigRes.json();

        const uploadedItems: UploadedVideoItem[] = [];
        const endpoint = `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/upload`;

        for (let idx = 0; idx < validatedFiles.length; idx++) {
          const { file, meta } = validatedFiles[idx];
          if (typeof maxFileSize === 'number' && file.size > maxFileSize) {
            throw new Error(`"${file.name}" exceeds ${(maxFileSize / (1024 * 1024)).toFixed(0)}MB limit.`);
          }

          const formData = new FormData();
          formData.append('file', file);
          formData.append('api_key', apiKey);
          formData.append('timestamp', String(timestamp));
          formData.append('signature', signature);
          formData.append('folder', folder);
          formData.append('allowed_formats', Array.isArray(allowedFormats) ? allowedFormats.join(',') : '');

          const secureUrl = await uploadToCloudinaryWithProgress(endpoint, formData, (ratio) => {
            const overall = Math.round(((idx + ratio) / validatedFiles.length) * 100);
            setProgress(Math.max(5, Math.min(99, overall)));
          });

          const rawName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
          uploadedItems.push({
            url: secureUrl,
            titleSuggested: rawName || 'Luxe Moon Video Reel',
            metadata: meta,
          });
        }

        setProgress(100);
        if (multiple && onBulkUploads) {
          onBulkUploads(uploadedItems);
        } else if (multiple && onBulkUrls) {
          onBulkUrls(uploadedItems.map((i) => i.url));
        } else if (uploadedItems[0]) {
          onChange(uploadedItems[0].url, uploadedItems[0].metadata);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Upload failed');
      } finally {
        setUploading(false);
      }
    },
    [context, multiple, onBulkUploads, onBulkUrls, onChange]
  );

  const { getRootProps, getInputProps, isDragActive, fileRejections } = useDropzone({
    onDrop,
    accept: {
      'video/mp4': ['.mp4'],
      'video/quicktime': ['.mov'],
      'video/webm': ['.webm'],
    },
    maxSize: limits.maxVideoBytes,
    maxFiles: multiple ? 10 : 1,
    disabled: uploading,
  });

  useEffect(() => {
    if (fileRejections.length > 0) {
      const firstErr = fileRejections[0].errors[0]?.message;
      setError(firstErr || `Unsupported or oversized video (max ${limits.maxVideoMb}MB).`);
    }
  }, [fileRejections, limits.maxVideoMb]);

  const handleUrlSubmit = () => {
    const trimmed = urlInput.trim();
    if (!isValidVideoUrl(trimmed)) {
      setError('Please enter a valid http(s) video URL');
      return;
    }
    setError('');
    onChange(trimmed);
  };

  const handleRemoveVideo = async () => {
    const urlToRemove = videoUrl;
    onChange('');
    setUrlInput('');
    setAspectWarning('');

    try {
      if (urlToRemove.includes('res.cloudinary.com')) {
        const urlParts = urlToRemove.split('/');
        const pathParts: string[] = [];
        let i = urlParts.length - 1;
        while (i >= 0 && urlParts[i] !== 'upload' && !/^v\d+$/.test(urlParts[i])) {
          pathParts.unshift(urlParts[i]);
          i--;
        }
        const publicId = pathParts.join('/').replace(/\.[^/.]+$/, '');
        if (publicId) {
          await fetch('/api/upload/delete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              publicId,
              resourceType: 'video',
              assetUrl: urlToRemove,
              ...(excludeShoppableVideoId ? { excludeShoppableVideoId } : {}),
            }),
          });
        }
      }
    } catch (err) {
      console.error('Failed to clean up video asset', err);
    }
  };

  const embedUrl = videoUrl ? getVideoEmbed(videoUrl) : null;

  return (
    <div className="space-y-3">
      <div className="flex gap-1 bg-stone-100 p-1 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setMode('upload')}
          className={`px-3 py-1.5 text-xs font-bold rounded-md transition-colors ${
            mode === 'upload' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500 hover:text-stone-700'
          }`}
        >
          <Upload className="w-3 h-3 inline mr-1" /> Upload Video
        </button>
        <button
          type="button"
          onClick={() => setMode('url')}
          className={`px-3 py-1.5 text-xs font-bold rounded-md transition-colors ${
            mode === 'url' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500 hover:text-stone-700'
          }`}
        >
          <LinkIcon className="w-3 h-3 inline mr-1" /> Paste URL
        </button>
      </div>

      {mode === 'url' ? (
        <div className="flex gap-2">
          <input
            type="url"
            aria-label="Direct MP4, YouTube, or Vimeo URL"
            className="flex-1 p-2.5 border border-stone-200 rounded-xl text-sm focus:outline-none focus:border-amber-500"
            placeholder="https://... (MP4, YouTube Shorts/Watch, or Vimeo)"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
          />
          <button
            type="button"
            onClick={handleUrlSubmit}
            className="px-4 py-2 bg-stone-900 text-white text-sm font-bold rounded-xl hover:bg-stone-800"
          >
            Set
          </button>
        </div>
      ) : (
        <div
          {...getRootProps()}
          className={`border-2 border-dashed rounded-xl p-5 text-center cursor-pointer transition-colors ${
            isDragActive ? 'border-amber-500 bg-amber-50' : 'border-stone-300 hover:border-amber-400 hover:bg-stone-50/70'
          } ${uploading ? 'opacity-70 pointer-events-none' : ''}`}
        >
          <input {...getInputProps()} />
          {uploading ? (
            <div className="flex flex-col items-center gap-2 text-stone-600">
              <Loader2 className="w-7 h-7 animate-spin text-amber-600" />
              <span className="text-xs font-bold">Uploading & validating video... {progress}%</span>
              <div className="w-full max-w-[220px] h-1.5 bg-stone-200 rounded-full overflow-hidden">
                <div className="h-full bg-amber-600 transition-all duration-200" style={{ width: `${progress}%` }} />
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1.5 text-stone-500">
              <Video className="w-7 h-7 text-amber-700" />
              <span className="text-xs font-bold text-stone-800">
                {multiple
                  ? 'Drop up to 10 vertical 9:16 videos, or click to select'
                  : 'Drag & drop vertical video, or click to upload'}
              </span>
              <span className="text-[11px] text-stone-400">
                MP4 (H.264), MOV, or WebM • up to {limits.maxVideoMb}MB • max {limits.maxVideoDurationSeconds}s
              </span>
            </div>
          )}
        </div>
      )}

      {videoUrl && !multiple && (
        <div className="relative rounded-xl overflow-hidden border border-stone-200 bg-black aspect-[9/16] max-h-64 mx-auto">
          {embedUrl ? (
            <iframe
              src={embedUrl}
              className="w-full h-full"
              allowFullScreen
              allow="autoplay; encrypted-media"
              title="Community video preview"
            />
          ) : (
            <video src={videoUrl} controls muted playsInline className="w-full h-full object-cover" />
          )}
          <button
            type="button"
            aria-label="Remove video"
            onClick={handleRemoveVideo}
            className="absolute top-2 right-2 p-1.5 bg-red-600 text-white rounded-full shadow hover:bg-red-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {aspectWarning && (
        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{aspectWarning}</span>
        </p>
      )}
      {error && <p className="text-xs text-red-600 font-semibold">{error}</p>}
    </div>
  );
}
