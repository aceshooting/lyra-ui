import { installStubInternalsForTest, type StubElementInternals } from '../src/testing/index.js';

const internals: StubElementInternals = installStubInternalsForTest(document.body);
internals.states.add('blank');
internals.setValidity({ customError: true }, 'Required', document.body);
const valid: boolean = internals.validity.valid;
const form: HTMLFormElement | null = internals.form;

function readStates(stub: StubElementInternals): readonly string[] {
  return [...stub.states];
}

void [valid, form, readStates(internals)];
