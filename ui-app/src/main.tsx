import { completeBootPhase, markBootModuleStarted } from '@cknerv/ui/boot';
import { installBootShellReadout, reportBootFailure } from './boot-shell';
import { bootstrap } from './startup';

completeBootPhase('instrument');
markBootModuleStarted(performance.now());
installBootShellReadout();

void bootstrap().catch(reportBootFailure);
