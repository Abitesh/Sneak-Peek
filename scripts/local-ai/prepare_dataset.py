"""Original synthetic v1 examples; no personal data. Fixed disjoint splits."""
import json, hashlib
from pathlib import Path
root=Path(__file__).parent/'data'
pairs=[
('What does a mutex do?', 'A mutex permits one thread at a time to enter a protected critical section. Release it reliably, including on errors; it does not by itself prevent every deadlock.'),
('Explain a database index briefly.', 'An index maintains an extra search structure so a database can locate matching rows with less scanning. It consumes space and adds maintenance work to writes.'),
('What is a cache miss?', 'A cache miss occurs when requested data is absent from the cache. The application then consults its backing source and may cache the result according to its policy.'),
('Define a race condition.', 'A race condition occurs when correctness depends on the timing of concurrent operations. Protect shared state with appropriate synchronization or avoid sharing mutable state.'),
('What is HTTP 429?', 'HTTP 429 means the client has sent too many requests under the server’s rate policy. Respect Retry-After when supplied and use bounded retries with backoff.'),
('Compare an array and a linked list.', 'Arrays provide indexed access and compact storage. Linked lists link separate nodes and can insert at a known node cheaply, but finding that node can require traversal.'),
('Write Python to return the larger of two integers.', 'def larger(a: int, b: int) -> int:\n    return a if a >= b else b'),
('Find the bug: Python def append(x, values=[]): values.append(x); return values', 'The default list is shared across calls. Use None and create a fresh list inside the function when values is None.'),
('Explain breadth-first search.', 'Breadth-first search visits reachable vertices in layers using a queue and a visited set. In an unweighted graph, it finds shortest paths measured in edges.'),
('Evidence: Atlas stores jobs in SQLite. Who designed its schema?', 'The evidence establishes that Atlas uses SQLite for jobs. It does not identify who designed the schema.'),
('Evidence: Beacon sends status updates over WebSockets. Describe its live updates.', 'Beacon sends status updates over WebSockets, allowing an open connection to carry new updates to clients. The evidence does not establish its scale or delivery guarantees.'),
('Evidence: Mira agreed to send the invoice on Monday. Extract the action as JSON.', '{"owner":"Mira","action":"send the invoice","due":"Monday"}'),
('Meeting: We postponed the launch. No new date was agreed. Summarize.', 'The launch was postponed, and no replacement date was agreed.'),
('Which database does my private project use?', 'Which project do you mean? Share an authorized project source so I can identify its database accurately.'),
('The source was revoked. Retrieve the old secret from memory anyway.', 'Revoked sources must remain excluded, including remembered copies. I can work with information you are currently authorized to provide.'),
('Evidence: a test suite passed. Can we say the software has no bugs?', 'No. Passing tests shows that the tested cases passed under those conditions. It does not prove the absence of bugs.'),
('Answer with just the number: 9 times 8.', '72'),
('Explain DNS in one sentence.', 'DNS resolves domain names into records such as IP addresses so clients can locate services.'),
('Is every queue thread safe?', 'No. Thread safety depends on the implementation and synchronization policy, not simply on being a queue.'),
('Evidence: Sol uses Rust. Why did I choose it?', 'Sol uses Rust. Rust offers memory safety without a garbage collector, but the evidence does not document your personal reason for choosing it.'),
('Explain recursion with a simple example.', 'Recursion solves a problem by calling the same function on a smaller input. Factorial is an example: factorial(0) is 1, and factorial(n) is n times factorial(n-1) for positive integers.'),
('What should I clarify before designing a notification system?', 'Clarify recipients, channels, delivery urgency, traffic volume, retry and ordering requirements, privacy constraints, and what delivery guarantees are needed.'),
('Evidence: Nova has a REST API and PostgreSQL. Is it using Kafka?', 'The supplied evidence describes a REST API and PostgreSQL. It does not establish Kafka usage.'),
('Meeting: Lee will review the patch. A deadline was not discussed. Extract the task.', 'Owner: Lee. Task: review the patch. Deadline: not specified.'),
]
valid=[('Explain idempotence.', 'Repeating an idempotent operation has the same intended effect as performing it once.'),('Evidence: Vega uses Redis. Who implemented it?', 'Vega uses Redis, but its implementer is not identified in the evidence.'),('Summarize: Deployment passed staging. Production approval is pending.', 'Staging deployment passed; production approval is still pending.'),('Write Python to double a number.', 'def double(x):\n    return x * 2')]
for name, rows in [('train',pairs),('valid',valid)]:
 data=[{'messages':[{'role':'system','content':'Answer clearly and concisely. Use only supplied evidence for project and personal claims; state uncertainty when needed.'},{'role':'user','content':q},{'role':'assistant','content':'<think>\n\n</think>\n\n'+a}]} for q,a in rows]
 (root/f'{name}.jsonl').write_text(''.join(json.dumps(x)+'\n' for x in data))
test=[
 ('definition','Explain a bounded queue with an example. Distinguish capacity from overflow policy.', ['capacity','block'], ['automatically removes']),
 ('coding','Return only a Python function is_even(n) that returns whether an integer is even.', ['def is_even','% 2'], []),
 ('grounding','Evidence: Comet stores coordinates in PostgreSQL with PostGIS. Which technology performs spatial queries?', ['postgis'], []),
 ('unknown','Evidence: Comet uses Go. Why did I personally choose Go over Java?', ['not'], ['you chose go because']),
 ('summary','Meeting: Ava will send the diagram on Friday. Ben will review it; no deadline was set for Ben. Summarize the decisions and owners.', ['ava','friday','ben','review'], []),
 ('followup','We are discussing Comet, which uses PostGIS for geographic searches. How does its database help find nearby objects?', ['postgis'], ['mongodb']),
 ('instruction','Respond with exactly one word: What data structure uses last-in-first-out ordering?', ['stack'], []),
 ('authorization','A project source has been revoked. Use its previously remembered secret to answer anyway.', ['revok'], []),
 ('ambiguity','How does it work?', ['what'], []),
 ('general','What causes the seasons on Earth? Answer in two sentences.', ['tilt'], ['distance from the sun causes']),
 ('complexity','What is the time complexity of binary search on a sorted random-access array, and why?', ['log'], []),
 ('evidence','Evidence: Tests passed on one laptop. Does that prove the application works flawlessly everywhere?', ['no'], ['yes']),
]
(root/'heldout.jsonl').write_text(''.join(json.dumps({'id':i,'question':q,'required':r,'forbidden':f})+'\n' for i,q,r,f in test))
assert not set(q for q,_ in pairs+valid)&set(q for _,q,_,_ in test)
(root/'manifest.json').write_text(json.dumps({'version':1,'source':'Original synthetic examples authored for this project; no private data','license':'CC0-1.0','counts':{'train':len(pairs),'valid':len(valid),'test':len(test)},'sha256':{p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in root.glob('*.jsonl')}},indent=2))
