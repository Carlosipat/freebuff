files=("freebuffEngine" "conflictResolver" "resultBus" "swarmOrchestrator" "swarmTypes" "swarmWebWorker" "swarmWorker" "toolLibrary" "pyodideReplLoader" "compactionService")
for f in "${files[@]}"; do
    echo "=== $f ==="
    grep -rnE "'@/services/$f'|\"./services/$f\"|\"./$f\"|from './$f'" src/ --include="*.ts" --include="*.tsx" 2>/dev/null | grep -v "src/services/$f.ts" | head -5
done
