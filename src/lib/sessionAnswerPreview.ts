import { ANSWER_LENGTH_TARGETS, type SessionPreferences } from '../../electron/session/SessionPreferences.ts';
export const PREVIEW_QUESTION_TYPES=['Behavioral','Coding (algorithm problems)','Experience check','How-do-you','Situational','System design','Technical knowledge','Tell me about yourself'];
type Example = {
    question: string;
    opening: string;
    bridge: string;
    points: [string, string, string, string, string, string];
    fictional?: boolean;
};
const EXAMPLES: Record<string, Example> = {
    Behavioral: {
        question: 'Tell me about a time you handled a disagreement in a team.',
        fictional: true,
        opening: 'In a practice project, a teammate and I disagreed about whether to add a cache before our first public release.',
        bridge: 'We both wanted faster responses before the launch.',
        points: [
            'I suggested measuring the slow endpoint together so we could see where requests were spending time before choosing a fix.',
            'We compared our findings and discovered that the endpoint was repeating a database query it could avoid.',
            'We removed the extra query and ran the measurements again. The change brought the response time within our release target.',
            'We agreed to ship the query fix and revisit caching if later measurements showed that we needed it.',
            'I explained the result to the rest of the team so everyone understood the decision.',
            'I learned to agree on how to measure success before debating which solution to build.',
        ],
    },
    'Coding (algorithm problems)': {
        question: 'Given an array and a target, return the indices of two numbers that add up to the target.',
        opening: 'I’d scan the array once and keep a hash map from each previously seen number to its index in the array.',
        bridge: 'That map lets me look up a possible partner quickly.',
        points: [
            'For each number, I subtract it from the target and check whether the result is already in the map.',
            'If I find that complement, I return its stored index along with the current index.',
            'I insert the current value after the lookup, so I never use the same element twice.',
            'Equal values work because the second copy can find the first copy in the map.',
            'The algorithm takes O(n) expected time and O(n) extra space.',
            'I return an empty result when the input contains no matching pair.',
        ],
    },
    'Experience check': {
        question: 'What was your contribution to the project?',
        fictional: true,
        opening: 'In this example project, I implemented request validation for a REST endpoint and wrote tests for the input rules it enforced.',
        bridge: 'My focus was what the server accepted from clients.',
        points: [
            'I checked required fields and their types before allowing the endpoint to write any data to the database.',
            'Invalid input received a clear error response that showed the caller which fields to fix and resubmit.',
            'I covered valid input, missing fields and incorrect types in tests that ran against the endpoint.',
            'I checked that a rejected request left the database unchanged.',
            'We reviewed the validation rules together so the interface could display helpful errors.',
            'Other teammates built the interface and handled deployment.',
        ],
    },
    'How-do-you': {
        question: 'How do you investigate a slow API endpoint?',
        opening: 'I’d reproduce the slow request under representative conditions and measure where the time is going before I make any code changes.',
        bridge: 'I’d compare it with a request that performs normally.',
        points: [
            'I’d inspect traces to see how much time the request spends in application logic, database queries and external calls.',
            'If the database dominates, I’d inspect the slow query and its execution plan.',
            'I’d make the smallest change that addresses the measured cause of the slowdown.',
            'I’d rerun the same workload to compare response time before and after the change.',
            'I’d also verify the response data and check for regressions on other request paths.',
            'I’d record the baseline and the result so the team can repeat the measurement.',
        ],
    },
    Situational: {
        question: 'What would you do if a release introduced a serious bug?',
        opening: 'I’d first assess which users are affected and try to contain the failure while the team gathers enough information to investigate.',
        bridge: 'I’d also check whether the release can be rolled back safely.',
        points: [
            'If rollback is safe, I’d use it to restore service and check that the user-facing errors return to normal.',
            'I’d tell the team what we know, who owns the next step and when I’ll update them.',
            'I’d preserve the relevant logs and reproduce the failure using the smallest useful example.',
            'I’d land a targeted fix and check its behavior against the original failure.',
            'Before rolling the fix out widely, I’d watch the affected metrics during a limited release.',
            'After recovery, I’d add a regression check and review why the problem escaped detection.',
        ],
    },
    'System design': {
        question: 'How would you design a URL shortener?',
        opening: 'I’d map each short key to an original URL, with separate endpoints for creating links and redirecting users who open them.',
        bridge: 'I’d clarify traffic and expiry requirements before sizing the service.',
        points: [
            'A durable database would store each mapping, with a unique constraint so two links cannot receive the same key.',
            'The creation endpoint would validate URLs and retry with a different key after a collision.',
            'The redirect endpoint would look up the mapping and return the original URL as a redirect.',
            'For popular links, a cache could reduce database reads while the database remains the source of truth.',
            'An expired key should return a clear error, and cache expiry must respect link expiry.',
            'I’d measure redirect latency and limit abuse on link creation before scaling up.',
        ],
    },
    'Technical knowledge': {
        question: 'What is a database index, and what is its trade-off?',
        opening: 'A database index is a separate data structure that helps the database locate matching rows without checking every row in a table.',
        bridge: 'For example, consider a login lookup by email address.',
        points: [
            'An index on the email column can help the database find a user by their email without scanning every record.',
            'The index uses disk space and creates extra maintenance when the underlying rows change.',
            'The database can still choose a table scan, especially if the query matches many rows.',
            'I’d choose indexes based on frequent queries and check the plan to see what the database uses.',
            'For frequently written tables, I’d measure how much a proposed index adds to write latency.',
            'I’d remove redundant indexes only after confirming that important queries do not rely on them.',
        ],
    },
    'Tell me about yourself': {
        question: 'Tell me about yourself.',
        fictional: true,
        opening: 'I’m a developer interested in building reliable backend services, especially APIs that are easy for other people to integrate and maintain.',
        bridge: 'Most of my recent practice has focused on small APIs.',
        points: [
            'In one practice project, I built a service that validated incoming requests and stored the useful data in a database.',
            'I added tests around error responses because callers need to know how to fix invalid requests.',
            'I enjoy tracing a problem through the application and finding the smallest change that solves it.',
            'I’d like to deepen my experience with production systems and learn from engineers who operate them.',
            'I’m particularly interested in how teams balance reliability, delivery speed and ongoing maintenance.',
            'I’d bring a willingness to learn and a habit of checking that changes solve the original problem.',
        ],
    },
};
const PAIR_BY_PAIR: Example = {
    question: EXAMPLES['Coding (algorithm problems)'].question,
    opening: 'I’d start with a simple pair-by-pair solution in C. It tests each distinct pair of array elements against the target sum.',
    bridge: 'I keep the second index strictly after the first.',
    points: [
        'The outer loop chooses the first number. The inner loop checks each later number until it finds a matching sum.',
        'I widen one operand before addition to avoid overflowing the original integer type.',
        'If a sum matches, I write both indices to the output and return success.',
        'When no pair matches, I return failure without reading from the output array.',
        'This uses O(n²) time and O(1) extra space.',
        'A hash table could reduce expected running time to O(n) with additional storage.',
    ],
};
const CODE:Record<string,string>={
 'C++':'#include <unordered_map>\n#include <vector>\nstd::vector<int> twoSum(const std::vector<int>& a, int target) {\n    std::unordered_map<long long, int> seen;\n    for (int i = 0; i < static_cast<int>(a.size()); ++i) {\n        auto it = seen.find(static_cast<long long>(target) - a[i]);\n        if (it != seen.end()) return {it->second, i};\n        seen[a[i]] = i;\n    }\n    return {};\n}',
 Java:'import java.util.*;\nclass Solution {\n    int[] twoSum(int[] a, int target) {\n        Map<Long, Integer> seen = new HashMap<>();\n        for (int i = 0; i < a.length; i++) {\n            long need = (long) target - a[i];\n            if (seen.containsKey(need)) return new int[]{seen.get(need), i};\n            seen.put((long) a[i], i);\n        }\n        return new int[0];\n    }\n}',
 Python:'def two_sum(values, target):\n    seen = {}\n    for index, value in enumerate(values):\n        if target - value in seen:\n            return [seen[target - value], index]\n        seen[value] = index\n    return []',
 JavaScript:'function twoSum(values, target) {\n  const seen = new Map();\n  for (let i = 0; i < values.length; i++) {\n    if (seen.has(target - values[i])) return [seen.get(target - values[i]), i];\n    seen.set(values[i], i);\n  }\n  return [];\n}',
 TypeScript:'function twoSum(values: number[], target: number): number[] {\n  const seen = new Map<number, number>();\n  for (let i = 0; i < values.length; i++) {\n    const j = seen.get(target - values[i]);\n    if (j !== undefined) return [j, i];\n    seen.set(values[i], i);\n  }\n  return [];\n}',
 Go:'package solution\n\nfunc TwoSum(values []int, target int) []int {\n    seen := make(map[int]int)\n    for i, value := range values {\n        if j, ok := seen[target-value]; ok { return []int{j, i} }\n        seen[value] = i\n    }\n    return nil\n}',
 Rust:'use std::collections::HashMap;\npub fn two_sum(a: &[i32], target: i32) -> Option<(usize, usize)> {\n    let mut seen = HashMap::new();\n    for (i, &value) in a.iter().enumerate() {\n        let need = i64::from(target) - i64::from(value);\n        if let Some(&j) = seen.get(&need) { return Some((j, i)); }\n        seen.insert(i64::from(value), i);\n    }\n    None\n}',
 C:'#include <stddef.h>\n/* Simple baseline: O(n^2) time, O(1) extra space. */\nint two_sum(const int *a, size_t n, int target, size_t out[2]) {\n    for (size_t i = 0; i < n; ++i)\n        for (size_t j = i + 1; j < n; ++j)\n            if ((long long)a[i] + a[j] == target) {\n                out[0] = i; out[1] = j; return 1;\n            }\n    return 0;\n}',
};
/** Offline examples for the preferences preview. */
export function sessionAnswerPreview(type: string, p: SessionPreferences) {
    const coding = type.startsWith('Coding');
    const example = coding && p.codeLanguages.dsa === 'C' ? PAIR_BY_PAIR : EXAMPLES[type] ?? EXAMPLES.Behavioral;
    const style = (text: string) => p.tone === 'formal'
        ? text.replace(/I’d/g, 'I would').replace(/I’m/g, 'I am').replace(/I’ve/g, 'I have')
        : text;
    const words = (text: string) => text.trim().split(/\s+/).length;
    const target = ANSWER_LENGTH_TARGETS[p.length];
    const points = example.points.map(style);
    let opening = style(example.opening);
    const filler = 'Well, ';
    if (p.fillerWords && (p.format !== 'script-bullets' || words(opening) + 1 <= target.openingMax)) {
        opening = filler + (/^I[’ ]/.test(opening)
            ? opening : opening[0].toLowerCase() + opening.slice(1));
    }
    const bridged = p.length === 'short' ? opening : opening + ' ' + style(example.bridge);
    const combined = p.length === 'long' ? bridged + ' ' + points[0] : bridged;
    let script = opening;
    for (const point of points) {
        if (p.length === 'medium' && words(script) < target.scriptWords && words(script) + words(example.bridge) >= target.scriptWords) {
            script = opening + ' ' + style(example.bridge) + script.slice(opening.length);
        }
        const next = script + ' ' + point;
        if (p.length === 'medium' ? words(script) >= target.scriptWords
            : Math.abs(words(script) - target.scriptWords) <= Math.abs(words(next) - target.scriptWords)) break;
        script = next;
    }
    if (p.length === 'long') {
        const expanded = opening + ' ' + style(example.bridge) + script.slice(opening.length);
        if (Math.abs(words(expanded) - target.scriptWords) < Math.abs(words(script) - target.scriptWords)) script = expanded;
    }
    const supportingStart = p.length === 'long' ? 1 : 0;
    const support = p.format === 'bullets'
        ? [opening, ...points].slice(0, target.bullets)
        : points.slice(supportingStart, supportingStart + target.combinedBullets);
    const star = p.star && ['Behavioral', 'Experience check', 'Situational'].includes(type);
    const bullets = support.map((point, index) => {
        const label = !star ? '' : p.format === 'bullets' && index === 0 ? '**Situation & Task:** '
            : index === support.length - 1 ? (support.length === 1 || p.format === 'bullets' && support.length === 2 ? '**Action & Result:** ' : '**Result:** ')
                : '**Action:** ';
        return '- ' + label + point;
    }).join('\n');
    const answer = p.format === 'script' ? script : p.format === 'bullets' ? bullets
        : (star ? '**Situation & Task:** ' : '') + combined + '\n\n' + bullets;
    return { question: example.question, answer, fictional: example.fictional === true,
        code: coding ? { language: p.codeLanguages.dsa, text: CODE[p.codeLanguages.dsa] } : undefined };
}
