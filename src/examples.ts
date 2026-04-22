export const EXAMPLES = [
  {
    name: 'Flowchart',
    code: `graph TD
    A[Start] --> B{Is it raining?}
    B -- Yes --> C[Take Umbrella]
    B -- No --> D[Take Sunglasses]
    C --> E[Go Outside]
    D --> E
    `
  },
  {
    name: 'Sequence Diagram',
    code: `sequenceDiagram
    participant User
    participant System
    participant Database

    User->>System: Login Request
    activate System
    System->>Database: Query User Data
    activate Database
    Database-->>System: Return User Data
    deactivate Database
    System-->>User: Login Success
    deactivate System
    `
  },
  {
    name: 'Class Diagram',
    code: `classDiagram
    class Animal {
        +String name
        +int age
        +eat()
        +sleep()
    }
    class Dog {
        +String breed
        +bark()
    }
    class Cat {
        +String color
        +meow()
    }
    Animal <|-- Dog
    Animal <|-- Cat
    `
  },
  {
    name: 'State Diagram',
    code: `stateDiagram-v2
    [*] --> Idle
    Idle --> Processing: Start
    Processing --> Success: Finish
    Processing --> Error: Fail
    Error --> Idle: Retry
    Success --> [*]
    `
  },
  {
    name: 'Gantt Chart',
    code: `gantt
    title Project Timeline
    dateFormat  YYYY-MM-DD
    section Phase 1
    Requirements: 2024-01-01, 7d
    Design: 2024-01-08, 14d
    section Phase 2
    Development: 2024-01-22, 30d
    Testing: 2024-02-21, 14d
    section Phase 3
    Release: 2024-03-06, 2d
    `
  }
];
