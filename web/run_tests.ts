import { FPGAValidationSuite } from './src/tests/FPGAValidationSuite';

const report = FPGAValidationSuite.runEngineValidationSuite();
const ascii = FPGAValidationSuite.generateASCIIReport(report);

console.log(ascii);

// Ensure we fail if anything failed
const stagesAllPassed = Object.values(report.stagesTested).every(s => s.passed);
if (report.projectsFailed > 0 || !stagesAllPassed) {
  process.exit(1);
} else {
  process.exit(0);
}
