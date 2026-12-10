# Experimental image inference (not a release)

Runs in a restricted web worker with TinyCLIP q8 MIT model. It classifies only a possible visual subject, never urgency, pollution chemistry, injury, intentional harm or government findings. It may decline to suggest a category. No photo is uploaded by analysis. No production configuration change or enablement is included.

- [Original TinyCLIP model](https://huggingface.co/wkcn/TinyCLIP-ViT-8M-16-Text-3M-YFCC15M) (MIT).
- [Pinned ONNX model](https://huggingface.co/onnx-community/TinyCLIP-ViT-8M-16-Text-3M-YFCC15M-ONNX/tree/9463a9c508a344c837ffefe9d724f3827bf2dc79) (MIT). SHA-256 verified at build.
- [Transformers.js](https://github.com/huggingface/transformers.js) (Apache-2.0) and [ONNX Runtime](https://github.com/microsoft/onnxruntime) (MIT). Repeat licensing notices with any public bundled release.

The first download is roughly 50 MB. Permissive notices, representative real-photo validation beyond generated fixtures, runtime from an ordinary mobile device and hosting/traffic budget must be considered before enabling the feature publicly.

The initial proposal is now limited to visible water leaks; other prompts only help it reject ambiguous photos. Test-only public photos (not distributed in app): Leak in rusted pipe side view, Shamrock Lee, [CC BY 4.0](https://commons.wikimedia.org/wiki/File:Leak_in_rusted_pipe_side_view.jpg); Adams St Water Main SWB Geiser, Infrogmation of New Orleans, [CC BY 2.0](https://commons.wikimedia.org/wiki/File:Adams_St_Water_Main_SWB_Geiser.jpg). Fixture images are resized for inference only.
