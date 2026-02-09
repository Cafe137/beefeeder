#!/usr/bin/env node

import { Bee, FeedReader, PrivateKey, Topic } from '@ethersphere/bee-js'
import { Arrays, Dates, Strings, System } from 'cafe-utility'
import { argv, exit } from 'process'

const GLOBAL_TIMEOUT_MINUTES = 5

const beeUrl = Arrays.requireStringArgument(argv, 'bee-url')
const batchId = Arrays.requireStringArgument(argv, 'batch')
const apiHost = Arrays.requireStringArgument(argv, 'api-host')
const observationKey = Arrays.requireStringArgument(argv, 'observation-key')
const legacy = Arrays.getBooleanArgument(argv, 'legacy')

setTimeout(async () => {
    console.log(`Script timed out after ${GLOBAL_TIMEOUT_MINUTES} minutes`)
    await record(`swarm.${observationKey}.total-millis`, -1)
    exit(1)
}, Dates.minutes(GLOBAL_TIMEOUT_MINUTES))

const bee = new Bee(beeUrl)
const privateKey = new PrivateKey(Strings.randomHex(64))
const owner = privateKey.publicKey().address().toHex()
const topic = Topic.fromString(Strings.randomHex(64))
const writer = bee.makeFeedWriter(topic, privateKey)
const reader = bee.makeFeedReader(topic, owner)
const randomness = Strings.randomHex(64)

main()

async function main() {
    const startedAt = Date.now()
    for (let counter = 1; counter <= 10; counter++) {
        const data = JSON.stringify({ counter, randomness })
        if (legacy) {
            const uploadResult = await bee.uploadData(batchId, data)
            await writer.uploadReference(batchId, uploadResult.reference)
        } else {
            await writer.uploadPayload(batchId, data)
        }
        await read(reader, counter)
    }
    const totalMillis = Date.now() - startedAt
    await record(`swarm.${observationKey}.total-millis`, totalMillis)
    exit(0)
}

async function read(reader: FeedReader, expectedCounter: number) {
    await System.waitFor(
        async () => {
            if (legacy) {
                const { reference } = await reader.downloadReference()
                const feedUpdate = await bee.downloadData(reference)
                const data = feedUpdate.toJSON() as any
                return data.counter === expectedCounter
            } else {
                const feedUpdate = await reader.downloadPayload()
                const data = feedUpdate.payload.toJSON() as any
                return data.counter === expectedCounter
            }
        },
        { attempts: 600, waitMillis: Dates.seconds(1) }
    )
}

async function record(label: string, value: number) {
    await fetch(Strings.joinUrl([apiHost, `/observations/${label}/${value}`]), {
        method: 'POST',
        signal: AbortSignal.timeout(Dates.seconds(10))
    })
}
