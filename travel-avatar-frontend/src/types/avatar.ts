import type { AvatarAnimationController, MapSide } from '../utils/avatarAnimation';
import type { Gesture } from './messages';
import type { AvatarInteractionState } from '../stores/guideStore';

export interface Avatar3DProps {
    width?: number | `${number}%`;
    height?: number | `${number}%`;
    /**
     * Shared controller (normally created by GuideAvatar and driven from
     * guideStore). When omitted the component owns a private controller that
     * follows the optional props below.
     */
    controller?: AvatarAnimationController;
    interactionState?: AvatarInteractionState;
    gesture?: Gesture;
    /** Change this value to (re)trigger `gesture`, e.g. a step_focus speech_id. */
    gestureEventId?: string | null;
    mapSide?: MapSide;
    onReady?: () => void;
    onError?: (error: Error) => void;
}
