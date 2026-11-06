"""Allowlisted entry point for the packaged desktop worker."""
import sys
# PyTorch/ONNX may spawn a resource tracker; let PyInstaller's runtime hook
# handle those internal invocations before the task allowlist parses argv.
if __name__=='__main__':
    import multiprocessing
    multiprocessing.freeze_support()
import inspect_media, generate_readings, prepare_audio, separate_local
import transcribe_local, align_local, export_review, refine_line, lyrics_source, manage_models

TASKS={module.__name__+'.py':module.main for module in (
    inspect_media,generate_readings,prepare_audio,separate_local,transcribe_local,
    align_local,export_review,refine_line,lyrics_source,manage_models)}

if __name__=='__main__':
    try:
        if len(sys.argv)<2 or sys.argv[1] not in TASKS:raise ValueError('Unknown desktop worker task')
        name=sys.argv.pop(1);sys.argv[0]=name
        TASKS[name]()
    except Exception as error:
        import json
        print(json.dumps({'userError':str(error)[:400]},ensure_ascii=False),file=sys.stderr)
        sys.exit(1)
