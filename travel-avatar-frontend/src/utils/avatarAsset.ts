import { Asset } from 'expo-asset';

let cached: Promise<ArrayBuffer> | null = null;

/**
 * Loads the bundled avatar.glb as an ArrayBuffer. Works on web (Metro serves
 * the asset URL) and native (asset is resolved to a local file URI).
 * No network or third-party avatar service is involved.
 */
export function loadAvatarBuffer(): Promise<ArrayBuffer> {
    if (!cached) {
        cached = (async () => {
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            const asset = Asset.fromModule(require('../../assets/avatar.glb'));
            if (!asset.localUri) {
                await asset.downloadAsync();
            }
            const uri = asset.localUri ?? asset.uri;
            const response = await fetch(uri);
            if (!response.ok) {
                throw new Error(`Avatar asset request failed (${response.status})`);
            }
            return response.arrayBuffer();
        })().catch((error) => {
            cached = null; // allow a retry on the next mount
            throw error;
        });
    }
    return cached;
}
