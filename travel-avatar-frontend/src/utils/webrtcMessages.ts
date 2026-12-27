import {
    MessageType,
    type ClientMessage,
    type Preferences,
} from '../types/messages';

export type StepControlAction = 'next' | 'previous' | 'repeat' | 'goto';

export type PreferencesClientMessage = Extract<
    ClientMessage,
    { type: typeof MessageType.Preferences }
>;

export type StepControlClientMessage = Extract<
    ClientMessage,
    { type: typeof MessageType.StepControl }
>;

export type ImageChunkClientMessage = Extract<
    ClientMessage,
    { type: typeof MessageType.ImageChunk }
>;

export const DEFAULT_IMAGE_CHUNK_SIZE = 16000;

export function buildPreferencesMessage(preferences: Preferences): PreferencesClientMessage {
    return {
        type: MessageType.Preferences,
        ...preferences,
    };
}

export function buildStepControlMessage(
    action: StepControlAction,
    index?: number
): StepControlClientMessage {
    if (action === 'goto') {
        if (typeof index !== 'number' || !Number.isInteger(index) || index < 0) {
            throw new RangeError('step_control action "goto" requires a non-negative integer index');
        }
        return {
            type: MessageType.StepControl,
            action,
            index,
        };
    }

    return {
        type: MessageType.StepControl,
        action,
    };
}

export function createImageId(): string {
    return `img-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function buildImageChunkMessages(
    base64: string,
    options: {
        sessionId: string;
        imageId?: string;
        chunkSize?: number;
    }
): { imageId: string; chunks: ImageChunkClientMessage[] } {
    const sessionId = options.sessionId || 'default';
    const imageId = options.imageId || createImageId();
    const chunkSize = options.chunkSize ?? DEFAULT_IMAGE_CHUNK_SIZE;

    if (!Number.isInteger(chunkSize) || chunkSize <= 0) {
        throw new RangeError('chunkSize must be a positive integer');
    }

    const total = Math.max(1, Math.ceil(base64.length / chunkSize));
    const chunks: ImageChunkClientMessage[] = [];

    for (let index = 0; index < total; index++) {
        chunks.push({
            type: MessageType.ImageChunk,
            session_id: sessionId,
            image_id: imageId,
            index,
            total,
            chunk: base64.slice(index * chunkSize, (index + 1) * chunkSize),
        });
    }

    return { imageId, chunks };
}
