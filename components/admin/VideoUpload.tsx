'use client';

import React, { useState, useCallback, useEffect } from 'react';
import { useDropzone } from 'react-dropzone';
import { Video, Link as LinkIcon, Upload, X, Loader2 } from 'lucide-react';

interface VideoUploadProps {
    videoUrl: string;
    onChange: (url: string) => void;
    onBulkUrls?: (urls: string[]) => void;
    multiple?: boolean;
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

export function VideoUpload({ videoUrl, onChange, onBulkUrls, multiple = false }: VideoUploadProps) {
    const hasEmbedUrl = Boolean(videoUrl && getVideoEmbed(videoUrl));
    const [mode, setMode] = useState<'upload' | 'url'>(hasEmbedUrl ? 'url' : 'upload');
    const [uploading, setUploading] = useState(false);
    const [progress, setProgress] = useState<number>(0);
    const [error, setError] = useState('');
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

    const onDrop = useCallback(async (acceptedFiles: File[]) => {
        if (!acceptedFiles.length) return;
        setError('');
        setUploading(true);
        setProgress(5);

        try {
            const sigRes = await fetch('/api/upload', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ context: 'products', assetType: 'video' })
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
                maxFileSize
            } = await sigRes.json();

            const uploadedUrls: string[] = [];
            const endpoint = `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/upload`;

            for (let idx = 0; idx < acceptedFiles.length; idx++) {
                const file = acceptedFiles[idx];
                const formData = new FormData();
                formData.append('file', file);
                formData.append('api_key', apiKey);
                formData.append('timestamp', String(timestamp));
                formData.append('signature', signature);
                formData.append('folder', folder);
                formData.append('allowed_formats', Array.isArray(allowedFormats) ? allowedFormats.join(',') : '');
                formData.append('max_file_size', String(maxFileSize));

                const secureUrl = await uploadToCloudinaryWithProgress(endpoint, formData, (ratio) => {
                    const overall = Math.round(((idx + ratio) / acceptedFiles.length) * 100);
                    setProgress(Math.max(5, Math.min(99, overall)));
                });
                uploadedUrls.push(secureUrl);
            }

            setProgress(100);
            if (multiple && onBulkUrls) {
                onBulkUrls(uploadedUrls);
            } else if (uploadedUrls[0]) {
                onChange(uploadedUrls[0]);
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Upload failed');
        } finally {
            setUploading(false);
        }
    }, [multiple, onBulkUrls, onChange]);

    const { getRootProps, getInputProps, isDragActive } = useDropzone({
        onDrop,
        accept: {
            'video/mp4': ['.mp4'],
            'video/quicktime': ['.mov'],
            'video/webm': ['.webm'],
        },
        maxSize: 50 * 1024 * 1024,
        maxFiles: multiple ? 10 : 1,
        disabled: uploading,
    });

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
                        body: JSON.stringify({ publicId, resourceType: 'video' })
                    });
                }
            }
        } catch (err) {
            console.error('Failed to remove video from Cloudinary', err);
        }
    };

    const embedUrl = videoUrl ? getVideoEmbed(videoUrl) : null;

    return (
        <div className="space-y-3">
            <div className="flex gap-1 bg-stone-100 p-1 rounded-lg w-fit">
                <button
                    type="button"
                    onClick={() => setMode('upload')}
                    className={`px-3 py-1.5 text-xs font-bold rounded-md transition-colors ${mode === 'upload' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500 hover:text-stone-700'}`}
                >
                    <Upload className="w-3 h-3 inline mr-1" /> Upload Video
                </button>
                <button
                    type="button"
                    onClick={() => setMode('url')}
                    className={`px-3 py-1.5 text-xs font-bold rounded-md transition-colors ${mode === 'url' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500 hover:text-stone-700'}`}
                >
                    <LinkIcon className="w-3 h-3 inline mr-1" /> Paste URL
                </button>
            </div>

            {mode === 'url' ? (
                <div className="flex gap-2">
                    <input
                        type="url"
                        className="flex-1 p-2 border border-stone-200 rounded-lg text-sm"
                        placeholder="MP4, YouTube Shorts/Watch, or Vimeo URL"
                        value={urlInput}
                        onChange={e => setUrlInput(e.target.value)}
                    />
                    <button
                        type="button"
                        onClick={handleUrlSubmit}
                        className="px-4 py-2 bg-stone-900 text-white text-sm font-bold rounded-lg hover:bg-stone-800"
                    >
                        Set
                    </button>
                </div>
            ) : (
                <div
                    {...getRootProps()}
                    className={`border-2 border-dashed rounded-xl p-5 text-center cursor-pointer transition-colors ${isDragActive ? 'border-amber-500 bg-amber-50' : 'border-stone-300 hover:border-amber-400 hover:bg-stone-50/70'
                        } ${uploading ? 'opacity-70 pointer-events-none' : ''}`}
                >
                    <input {...getInputProps()} />
                    {uploading ? (
                        <div className="flex flex-col items-center gap-2 text-stone-600">
                            <Loader2 className="w-7 h-7 animate-spin text-amber-600" />
                            <span className="text-xs font-bold">Uploading video... {progress}%</span>
                            <div className="w-full max-w-[200px] h-1.5 bg-stone-200 rounded-full overflow-hidden">
                                <div className="h-full bg-amber-600 transition-all duration-200" style={{ width: `${progress}%` }} />
                            </div>
                        </div>
                    ) : (
                        <div className="flex flex-col items-center gap-1.5 text-stone-500">
                            <Video className="w-7 h-7 text-amber-700" />
                            <span className="text-xs font-bold text-stone-800">
                                {multiple ? 'Drop up to 10 vertical videos, or click to select' : 'Drag & drop video, or click to upload'}
                            </span>
                            <span className="text-[11px] text-stone-400">MP4, MOV, WebM up to 50MB</span>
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

            {error && <p className="text-xs text-red-600 font-semibold">{error}</p>}
        </div>
    );
}
