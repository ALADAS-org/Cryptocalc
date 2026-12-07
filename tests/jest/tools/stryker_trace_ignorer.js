/**
 * ============================================================================
 * Mutation testing (StrykerJS): ignore the traces (plan 2.8)
 * ============================================================================
 * The text of a trace is not tested: a mutant of a statement which only calls
 * a trace function (pretty_log, pretty_func_header_log, console.log...) is
 * reported "Ignored", with the reason below, instead of "Survived".
 *
 * Stryker "ignorer" plugin, declared in stryker.config.cjs ('plugins', 'ignorers').
 * NB: the plugin object is written as declareValuePlugin() returns it, without
 *     requiring '@stryker-mutator/api' (not a direct dependency).
 * ============================================================================
 */
'use strict';

const TRACE_IGNORER = 'TraceIgnorer';

// Functions whose only effect is a trace
const TRACE_FUNCTIONS = ['pretty_log', 'pretty_func_header_log', 'pretty_func_header_format', 'trace2Main'];
const TRACE_METHODS   = { console: ['log', 'debug', 'info'] };

const IGNORE_REASON = 'Trace text: not tested (plan 2.8)';

// true when 'callee' (a Babel node) is a trace function or method
const isTraceCallee = (callee) => {
  if (callee.type === 'Identifier') return TRACE_FUNCTIONS.includes(callee.name);
  if (callee.type === 'MemberExpression' && callee.object.type === 'Identifier' && callee.property.type === 'Identifier') {
    const methods = TRACE_METHODS[callee.object.name];
    return methods !== undefined && methods.includes(callee.property.name);
  }
  return false;
};

const traceIgnorer = {
  // 'path': Babel NodePath of the node which would be mutated (and of its parents)
  shouldIgnore(path) {
    if (   path.isExpressionStatement()
        && path.node.expression.type === 'CallExpression'
        && isTraceCallee(path.node.expression.callee)) {
      return IGNORE_REASON;
    }
    return undefined;
  },
};

// NB: Stryker imports this file as an ES module: one 'exports.x =' per name (named exports)
exports.TRACE_IGNORER   = TRACE_IGNORER;
exports.TRACE_FUNCTIONS = TRACE_FUNCTIONS;
exports.isTraceCallee   = isTraceCallee;
exports.traceIgnorer    = traceIgnorer;
exports.strykerPlugins  = [{ kind: 'Ignore', name: TRACE_IGNORER, value: traceIgnorer }];
