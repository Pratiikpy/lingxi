/**
 * VillageBook's ABI (contracts/src/VillageBook.sol, row V of plan 41): the village pet's brain week by week. Copied
 * from forge's compiled output; a test checks it still matches the contract.
 */
export const villageBookAbi = [
  {
    type: "function",
    name: "count",
    inputs: [],
    outputs: [
      {
        name: "",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "factory",
    inputs: [],
    outputs: [
      {
        name: "",
        type: "address",
        internalType: "contract ITapeOutFactory",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "latest",
    inputs: [],
    outputs: [
      {
        name: "",
        type: "tuple",
        internalType: "struct VillageBook.Week",
        components: [
          {
            name: "week",
            type: "uint64",
            internalType: "uint64",
          },
          {
            name: "recordedAt",
            type: "uint64",
            internalType: "uint64",
          },
          {
            name: "processor",
            type: "address",
            internalType: "address",
          },
          {
            name: "circuitId",
            type: "uint256",
            internalType: "uint256",
          },
          {
            name: "tally",
            type: "bytes32",
            internalType: "bytes32",
          },
        ],
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "record",
    inputs: [
      {
        name: "week",
        type: "uint64",
        internalType: "uint64",
      },
      {
        name: "processor",
        type: "address",
        internalType: "address",
      },
      {
        name: "circuitId",
        type: "uint256",
        internalType: "uint256",
      },
      {
        name: "tally",
        type: "bytes32",
        internalType: "bytes32",
      },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "weekAt",
    inputs: [
      {
        name: "i",
        type: "uint256",
        internalType: "uint256",
      },
    ],
    outputs: [
      {
        name: "",
        type: "tuple",
        internalType: "struct VillageBook.Week",
        components: [
          {
            name: "week",
            type: "uint64",
            internalType: "uint64",
          },
          {
            name: "recordedAt",
            type: "uint64",
            internalType: "uint64",
          },
          {
            name: "processor",
            type: "address",
            internalType: "address",
          },
          {
            name: "circuitId",
            type: "uint256",
            internalType: "uint256",
          },
          {
            name: "tally",
            type: "bytes32",
            internalType: "bytes32",
          },
        ],
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "writer",
    inputs: [],
    outputs: [
      {
        name: "",
        type: "address",
        internalType: "address",
      },
    ],
    stateMutability: "view",
  },
  {
    type: "event",
    name: "WeekRecorded",
    inputs: [
      {
        name: "week",
        type: "uint64",
        indexed: true,
        internalType: "uint64",
      },
      {
        name: "processor",
        type: "address",
        indexed: true,
        internalType: "address",
      },
      {
        name: "circuitId",
        type: "uint256",
        indexed: false,
        internalType: "uint256",
      },
      {
        name: "tally",
        type: "bytes32",
        indexed: false,
        internalType: "bytes32",
      },
    ],
    anonymous: false,
  },
  {
    type: "error",
    name: "EmptyTally",
    inputs: [],
  },
  {
    type: "error",
    name: "NoWeeks",
    inputs: [],
  },
  {
    type: "error",
    name: "NotAPetBrain",
    inputs: [],
  },
  {
    type: "error",
    name: "NotAProcessor",
    inputs: [],
  },
  {
    type: "error",
    name: "NotWriter",
    inputs: [],
  },
  {
    type: "error",
    name: "WeekNotNew",
    inputs: [
      {
        name: "last",
        type: "uint64",
        internalType: "uint64",
      },
    ],
  },
  {
    type: "error",
    name: "ZeroAddress",
    inputs: [],
  },
] as const;
