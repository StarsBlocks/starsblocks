import { wallet } from '@/lib/wallet'
import { Script, Utils, PrivateKey, Beef } from '@bsv/sdk'

const WHATSONCHAIN_BROADCAST_URL = 'https://api.whatsonchain.com/v1/bsv/main/tx/raw'

export interface WasteRegistrationData {
  user: string
  collector_id: string
  product_type: string
  amount: number
  points: number
}

export interface BlockchainWriteResult {
  success: boolean
  txid: string
  tx?: unknown
}

/**
 * Broadcast directo a WhatsOnChain para garantizar que la tx llegue a la red
 */
async function broadcastToWhatsOnChain(rawTxHex: string): Promise<{ success: boolean; txid?: string; error?: string }> {
  try {
    const response = await fetch(WHATSONCHAIN_BROADCAST_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ txhex: rawTxHex })
    })

    const result = await response.text()

    if (response.ok) {
      // WhatsOnChain devuelve el txid si fue exitoso
      console.log('WhatsOnChain broadcast SUCCESS:', result)
      return { success: true, txid: result.replace(/"/g, '') }
    } else {
      // Si ya existe la tx, también es OK
      if (result.includes('Transaction already in the mempool') || result.includes('txn-already-known')) {
        console.log('Transaction already broadcast (OK)')
        return { success: true }
      }
      console.error('WhatsOnChain broadcast FAILED:', result)
      return { success: false, error: result }
    }
  } catch (error) {
    console.error('WhatsOnChain broadcast ERROR:', error)
    return { success: false, error: String(error) }
  }
}

/**
 * Escribe datos en la blockchain BSV usando OP_RETURN
 */
export async function writeToBlockchain(data: string): Promise<BlockchainWriteResult> {
  if (!data || typeof data !== 'string') {
    throw new Error('Missing or invalid data parameter')
  }

  const lockingScript = Script.fromASM(
    `OP_FALSE OP_RETURN ${Utils.toHex(Utils.toArray(data, 'utf8'))}`
  )

  console.log('=== BLOCKCHAIN WRITE ===')
  console.log('Data:', data.substring(0, 100) + (data.length > 100 ? '...' : ''))

  // 1. Crear la transacción con Babbage wallet
  const result = await wallet.createAction({
    description: `Write data: ${data}`,
    outputs: [
      {
        lockingScript: lockingScript.toHex(),
        satoshis: 0,
        outputDescription: 'Data inscription'
      }
    ],
    options: {
      randomizeOutputs: false
    }
  })

  console.log('Babbage txid:', result?.txid)

  // 2. Extraer el raw tx del BEEF y hacer broadcast directo
  if (result.tx) {
    try {
      const beef = Beef.fromBinary(result.tx)
      if (beef.txs && beef.txs.length > 0) {
        // La última tx en el BEEF es la nueva
        const newestTx = beef.txs[beef.txs.length - 1]
        if (newestTx._tx) {
          const rawTxHex = newestTx._tx.toHex()
          console.log('Broadcasting to WhatsOnChain...')
          const broadcastResult = await broadcastToWhatsOnChain(rawTxHex)
          if (broadcastResult.success) {
            console.log('Broadcast confirmed!')
          } else {
            console.warn('Broadcast warning:', broadcastResult.error)
          }
        }
      }
    } catch (beefError) {
      console.warn('BEEF parsing warning (tx may still be broadcast by Babbage):', beefError)
    }
  }

  console.log('========================')

  return {
    success: true,
    txid: result?.txid || 'unknown',
    tx: result.tx
  }
}

/**
 * Registra una transacción de reciclaje en la blockchain
 */
export async function registerWasteOnChain(data: WasteRegistrationData): Promise<string> {
  const jsonData = JSON.stringify(data)
  const result = await writeToBlockchain(jsonData)
  return result.txid
}

export async function verifyTransaction(txHash: string): Promise<boolean> {
  // TODO: Verificar transacción en blockchain
  console.log('Verificando tx:', txHash)
  return true
}

export interface WalletKeys {
  publicKey: string
  privateKey: string
  address: string
}

export async function createWallet(): Promise<WalletKeys> {
  try {
    // Generate a new random private key
    const privateKey = PrivateKey.fromRandom()
    const publicKey = privateKey.toPublicKey()
    const address = publicKey.toAddress()

    // Log wallet info for debugging
    console.log('=== New Wallet Created ===')
    console.log('Private Key:', privateKey.toHex())
    console.log('Public Key:', publicKey.toString())
    console.log('Address:', address)
    console.log('==========================')

    // Return keys as object
    return {
      publicKey: publicKey.toString(),
      privateKey: privateKey.toHex(),
      address: String(address)
    }

  } catch (error: any) {
    console.error('Create Wallet Error:', error)
    throw error
  }
}