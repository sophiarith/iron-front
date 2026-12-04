// Loads the official GLTFLoader + SkeletonUtils as modules and hands them to the classic scripts.
import { GLTFLoader } from './jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from './jsm/utils/SkeletonUtils.js';
window.GLTFLoader = GLTFLoader;
window.SkeletonUtils = SkeletonUtils;
window.dispatchEvent(new Event('gltf-ready'));
