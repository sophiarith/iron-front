// Loads the official GLTFLoader as a module and hands it to the classic scripts.
import { GLTFLoader } from './jsm/loaders/GLTFLoader.js';
window.GLTFLoader = GLTFLoader;
window.dispatchEvent(new Event('gltf-ready'));
